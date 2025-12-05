// src/services/scraper.js
// Browser-based Google scraper that connects to user's existing Chrome
const puppeteer = require('puppeteer-core');
const axios = require('axios');
const path = require('path');
const fs = require('fs');

const CHROME_DEBUG_PORT = 9222;
const CHROME_DEBUG_URL = `http://localhost:${CHROME_DEBUG_PORT}`;

// BLOCKLIST: Never click on ads from these domains (to avoid charging your own clients)
const BLOCKED_DOMAINS = [
  'evergreen.solar',
  'goevergreen.solar',
  'globalroofing.com'
];

// Check if a URL belongs to a blocked domain
function isBlockedDomain(url) {
  if (!url) return false;
  const lowerUrl = url.toLowerCase();
  return BLOCKED_DOMAINS.some(domain => lowerUrl.includes(domain.toLowerCase()));
}

let connectedBrowser = null;

// Helper function for delays (replaces deprecated page.waitForTimeout)
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Get screenshot directory from env or use default
function getScreenshotDir() {
  const dir = process.env.SCREENSHOT_OUTPUT_PATH || path.join(process.cwd(), 'output', 'screenshots');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

// Generate filename for screenshots
function generateScreenshotFilename(keyword, position, type) {
  const date = new Date().toISOString().split('T')[0].replace(/-/g, '');
  const sanitizedKeyword = keyword.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
  return `${date}_${sanitizedKeyword}_${position}_${type}.png`;
}

// Check if Chrome is running with remote debugging enabled
async function checkChromeConnection() {
  try {
    const response = await axios.get(`${CHROME_DEBUG_URL}/json/version`, { timeout: 2000 });
    return {
      connected: true,
      browser: response.data.Browser,
      webSocketUrl: response.data.webSocketDebuggerUrl
    };
  } catch (error) {
    return {
      connected: false,
      error: 'Chrome not running with remote debugging',
      instructions: [
        'Close all Chrome windows completely',
        'Open Terminal and run:',
        'macOS: /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-debug-profile',
        'Windows: chrome.exe --remote-debugging-port=9222',
        'Linux: google-chrome --remote-debugging-port=9222',
        'Then refresh this page'
      ]
    };
  }
}

// Connect to existing Chrome browser
async function connectToChrome() {
  // Always disconnect first to avoid stale connections
  if (connectedBrowser) {
    try {
      connectedBrowser.disconnect();
    } catch (e) {}
    connectedBrowser = null;
  }

  // Check if Chrome is available
  const status = await checkChromeConnection();
  if (!status.connected) {
    throw new Error(`Chrome not available: ${status.error}. ${status.instructions.join(' ')}`);
  }

  try {
    console.log('Connecting to Chrome on port 9222...');
    connectedBrowser = await puppeteer.connect({
      browserURL: CHROME_DEBUG_URL,
      defaultViewport: null
    });
    console.log('Connected to Chrome successfully');
    return connectedBrowser;
  } catch (error) {
    connectedBrowser = null;
    throw new Error(`Failed to connect to Chrome: ${error.message}. Try restarting Chrome with: /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-debug-profile`);
  }
}

// Disconnect from Chrome (doesn't close the browser)
async function disconnectFromChrome() {
  if (connectedBrowser) {
    try {
      connectedBrowser.disconnect();
    } catch (e) {}
    connectedBrowser = null;
  }
}

// Scrape Google ads using connected Chrome
async function scrapeGoogleAds(keyword, options = {}) {
  const { onProgress, latitude, longitude } = options;
  let page = null;

  try {
    const browser = await connectToChrome();

    // Create a new tab (don't mess with user's existing tabs)
    console.log('Creating new tab for search...');
    page = await browser.newPage();

    // Handle geolocation based on whether coordinates are provided
    if (latitude !== undefined && longitude !== undefined) {
      // CUSTOM LOCATION: Spoof geolocation to provided coordinates
      console.log(`Spoofing geolocation to: ${latitude}, ${longitude}`);
      onProgress?.({ status: 'spoofing_location', message: `Setting location to ${latitude.toFixed(4)}, ${longitude.toFixed(4)}...` });

      const context = browser.defaultBrowserContext();
      await context.overridePermissions('https://www.google.com', ['geolocation']);

      await page.setGeolocation({
        latitude,
        longitude,
        accuracy: 100
      });
    } else {
      // LIVE LOCATION: Clear any cached Google location by deleting location cookies
      console.log('Using real browser location - clearing Google location cookies...');

      // Clear Google's location-related cookies to force fresh location detection
      const client = await page.target().createCDPSession();
      await client.send('Network.clearBrowserCookies');
      console.log('Cleared browser cookies for fresh location');
    }

    // Navigate to Google
    console.log('Navigating to Google...');
    onProgress?.({ status: 'navigating', message: 'Opening Google...' });

    await page.goto('https://www.google.com', {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    // Small delay to appear more human
    await delay(500 + Math.random() * 500);

    // Find and use the search input
    console.log(`Searching for: "${keyword}"`);
    onProgress?.({ status: 'searching', keyword });

    // Try multiple selectors for the search input
    const searchSelectors = [
      'textarea[name="q"]',
      'input[name="q"]',
      'input[title="Search"]',
      '#APjFqb'
    ];

    let searchInput = null;
    for (const selector of searchSelectors) {
      searchInput = await page.$(selector);
      if (searchInput) break;
    }

    if (!searchInput) {
      throw new Error('Could not find Google search input');
    }

    // Clear any existing text and type the search query
    await searchInput.click({ clickCount: 3 }); // Select all
    await delay(100);
    await searchInput.type(keyword, { delay: 30 + Math.random() * 50 });
    await delay(300 + Math.random() * 200);

    // Press Enter to search
    await page.keyboard.press('Enter');

    // Wait for results
    onProgress?.({ status: 'waiting', message: 'Waiting for results...' });
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 });
    await delay(1500 + Math.random() * 500);

    // Check for CAPTCHA
    const hasCaptcha = await page.evaluate(() => {
      return !!(
        document.querySelector('iframe[src*="recaptcha"]') ||
        document.querySelector('#recaptcha') ||
        document.querySelector('.g-recaptcha') ||
        document.body?.textContent?.includes('unusual traffic from your computer')
      );
    });

    if (hasCaptcha) {
      console.log('CAPTCHA detected! Please solve it in the browser window.');
      onProgress?.({ status: 'captcha', message: 'Please solve CAPTCHA in browser...' });

      // Wait for user to solve CAPTCHA (up to 2 minutes)
      let captchaSolved = false;
      for (let i = 0; i < 24; i++) { // 24 * 5 seconds = 2 minutes
        await delay(5000);
        const stillHasCaptcha = await page.evaluate(() => {
          return !!(
            document.querySelector('iframe[src*="recaptcha"]') ||
            document.querySelector('#recaptcha') ||
            document.body?.textContent?.includes('unusual traffic')
          );
        });
        if (!stillHasCaptcha) {
          captchaSolved = true;
          console.log('CAPTCHA solved!');
          onProgress?.({ status: 'captcha_solved', message: 'CAPTCHA solved!' });
          break;
        }
      }

      if (!captchaSolved) {
        return { ads: [], captcha: true, message: 'CAPTCHA timeout' };
      }
    }

    // SCROLL TO BOTTOM to load all ads (top and bottom)
    console.log('Scrolling to load all ads...');
    onProgress?.({ status: 'scrolling', message: 'Scrolling to find all ads...' });

    await page.evaluate(async () => {
      // Scroll to bottom slowly to trigger lazy loading
      const scrollStep = 500;
      const scrollDelay = 100;
      let currentPosition = 0;
      const maxScroll = document.body.scrollHeight;

      while (currentPosition < maxScroll) {
        window.scrollTo(0, currentPosition);
        currentPosition += scrollStep;
        await new Promise(r => setTimeout(r, scrollDelay));
      }

      // Scroll to very bottom
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise(r => setTimeout(r, 500));

      // Scroll back to top
      window.scrollTo(0, 0);
      await new Promise(r => setTimeout(r, 300));
    });

    await delay(500);

    console.log('Extracting sponsored ads...');
    onProgress?.({ status: 'extracting', message: 'Extracting ads...' });

    // Extract sponsored ads from the page with improved logic
    const adData = await page.evaluate(() => {
      const results = [];
      const processedHeadlines = new Set(); // Track by headline to avoid duplicates

      // Debug: log page structure
      console.log('Page title:', document.title);
      console.log('#tads exists:', !!document.getElementById('tads'));
      console.log('#tadsb exists:', !!document.getElementById('tadsb'));

      // Find all ad containers
      const topAdsContainer = document.getElementById('tads');
      const bottomAdsContainer = document.getElementById('tadsb');

      function extractAdsFromContainer(container, location) {
        if (!container) {
          console.log(`No ${location} container found`);
          return;
        }

        console.log(`Processing ${location} container...`);

        // Get all elements that could be ads (look for divs with aclk links)
        const allDivs = container.querySelectorAll('div');
        console.log(`Found ${allDivs.length} divs in ${location}`);

        for (const block of allDivs) {
          // Must have an aclk link to be a real ad
          const adLink = block.querySelector('a[href*="aclk"]');
          if (!adLink) continue;

          const blockText = block.textContent || '';

          // Skip very small blocks (headers, labels) or very large ones
          if (blockText.length < 100 || blockText.length > 5000) continue;

          // Skip Local Services Ads section entirely
          if (blockText.includes('Google Screened') ||
              blockText.includes('Google Guaranteed') ||
              blockText.includes('Local Services Ads') ||
              blockText.includes('Background checked')) {
            console.log('Skipping Local Services Ad');
            continue;
          }

          try {
            // === HEADLINE (primary identifier) ===
            let headline = '';
            const h3El = block.querySelector('h3');
            if (h3El) {
              headline = h3El.textContent?.trim() || '';
            } else {
              const roleHeading = block.querySelector('[role="heading"]');
              if (roleHeading) {
                headline = roleHeading.textContent?.trim() || '';
              }
            }

            // Skip if no real headline or it's a section header
            if (!headline || headline.length < 5) {
              continue;
            }
            if (headline.toLowerCase() === 'sponsored' ||
                headline.toLowerCase().startsWith('sponsored ') ||
                headline.toLowerCase() === 'ads') {
              continue;
            }

            // Skip duplicates (same headline = same ad)
            if (processedHeadlines.has(headline)) {
              console.log('Skipping duplicate:', headline);
              continue;
            }
            processedHeadlines.add(headline);

            // === COMPANY & DISPLAY URL ===
            let company = '';
            let displayUrl = '';

            // Look for cite element or span with domain
            const citeEl = block.querySelector('cite');
            const urlSpan = block.querySelector('span[data-dtld]');

            if (citeEl) {
              displayUrl = citeEl.textContent?.trim() || '';
            } else if (urlSpan) {
              displayUrl = urlSpan.textContent?.trim() || '';
            } else {
              // Look for URL-like text
              const spans = block.querySelectorAll('span');
              for (const span of spans) {
                const text = span.textContent?.trim() || '';
                if (text.match(/^[a-z0-9][-a-z0-9]*\.[a-z]{2,}/i) && text.length < 100 && !text.includes(' ')) {
                  displayUrl = text;
                  break;
                }
              }
            }

            if (displayUrl) {
              let domain = displayUrl.replace(/^https?:\/\//, '').split('/')[0].split(' ')[0];
              company = domain.replace(/^www\./, '');
            }

            // === MAIN AD LINK (already found as adLink) ===
            const landingUrl = adLink?.href || '';

            if (!landingUrl) {
              console.log('No landing URL found for:', headline);
              continue;
            }

            // === DESCRIPTION - look for the main description text ===
            let description = '';

            // Method 1: Look for divs with substantial text that aren't headlines or URLs
            const textDivs = block.querySelectorAll('div, span');
            const descCandidates = [];

            for (const el of textDivs) {
              // Skip if it contains the headline or is the headline
              if (el.querySelector('h3') || el.tagName === 'H3') continue;

              const text = el.textContent?.trim() || '';

              // Good description characteristics:
              // - Between 50-500 chars
              // - Doesn't contain the display URL
              // - Doesn't start with common non-description patterns
              // - Has sentence-like structure
              if (text.length >= 50 &&
                  text.length <= 500 &&
                  !text.includes(displayUrl) &&
                  !text.toLowerCase().startsWith('sponsored') &&
                  !text.match(/^https?:\/\//) &&
                  !text.match(/^\d+\s+(reviews?|ratings?)/i) &&
                  text !== headline &&
                  !text.includes(headline)) {

                // Check if this is a "leaf" element (no children with same text)
                const childTexts = Array.from(el.children).map(c => c.textContent?.trim());
                const isLeaf = !childTexts.some(ct => ct === text);

                if (isLeaf || el.children.length === 0) {
                  descCandidates.push({ text, length: text.length });
                }
              }
            }

            // Pick the best description (prefer longer, more complete ones)
            if (descCandidates.length > 0) {
              descCandidates.sort((a, b) => b.length - a.length);
              description = descCandidates[0].text;
            }

            // === LOCATION EXTENSION (business address) ===
            let locationExtension = '';
            const addressPatterns = [
              /\d+\s+[\w\s]+(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Boulevard|Blvd|Lane|Ln|Way|Court|Ct|Circle|Cir|Place|Pl)[\s,]+[\w\s]+,\s*[A-Z]{2}/gi,
              /\d+\s+[\w\s]+,\s*[\w\s]+,\s*[A-Z]{2}\s*\d{5}/gi
            ];

            for (const pattern of addressPatterns) {
              const match = blockText.match(pattern);
              if (match) {
                locationExtension = match[0].trim();
                break;
              }
            }

            // === HOURS ===
            let hours = '';
            const hoursPatterns = [
              /Open\s+(?:today\s+)?[·⋅•]\s*\d{1,2}:\d{2}\s*(?:AM|PM)?\s*[–-]\s*\d{1,2}:\d{2}\s*(?:AM|PM)?/i,
              /Open\s+(?:today|now|24\s*hours?)/i,
              /Closed\s+(?:today|now)?/i,
              /Opens?\s+(?:at\s+)?\d{1,2}:\d{2}\s*(?:AM|PM)?/i
            ];
            for (const pattern of hoursPatterns) {
              const match = blockText.match(pattern);
              if (match) {
                hours = match[0].trim();
                break;
              }
            }

            // === CTA BUTTON ===
            let ctaButton = '';
            const ctaPatterns = [
              /Get\s+(?:a\s+)?(?:free\s+)?(?:quote|estimate)/i,
              /Request\s+(?:a\s+)?(?:free\s+)?(?:quote|estimate|consultation)/i,
              /Schedule\s+(?:a\s+)?(?:free\s+)?(?:consultation|appointment|call)/i,
              /Call\s+(?:now|today|us)/i,
              /Book\s+(?:now|online|appointment)/i,
              /Free\s+(?:quote|estimate|consultation)/i
            ];

            // Look for actual button/link elements with CTA text
            const ctaElements = block.querySelectorAll('a[href*="aclk"], button, [role="button"]');
            for (const el of ctaElements) {
              const text = el.textContent?.trim() || '';
              if (text.length > 3 && text.length < 50) {
                for (const pattern of ctaPatterns) {
                  if (pattern.test(text)) {
                    ctaButton = text;
                    break;
                  }
                }
              }
              if (ctaButton) break;
            }

            // === PHONE NUMBER ===
            let phone = '';
            const phonePattern = /(\+?1?[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/;
            const phoneMatch = blockText.match(phonePattern);
            if (phoneMatch) {
              phone = phoneMatch[1].trim();
            }

            // === SITELINKS ===
            const sitelinks = [];
            const allLinks = block.querySelectorAll('a[href*="aclk"]');
            const seenTitles = new Set([headline]); // Don't include main headline

            for (const link of allLinks) {
              const linkText = link.textContent?.trim() || '';

              // Skip if it's the main headline or too short/long
              if (!linkText ||
                  linkText.length < 3 ||
                  linkText.length > 60 ||
                  linkText === headline ||
                  seenTitles.has(linkText) ||
                  linkText.match(/^https?:\/\//) ||
                  linkText.toLowerCase() === 'sponsored') {
                continue;
              }

              seenTitles.add(linkText);

              // Try to find description near this sitelink
              let sitelinkDesc = '';
              const parent = link.closest('div');
              if (parent) {
                const nearbyText = parent.textContent?.replace(linkText, '')?.trim() || '';
                if (nearbyText.length > 10 && nearbyText.length < 150) {
                  sitelinkDesc = nearbyText;
                }
              }

              sitelinks.push({
                title: linkText,
                description: sitelinkDesc,
                url: link.href
              });
            }

            // Get element selector for screenshot
            const elementId = `ad-${results.length}`;
            block.setAttribute('data-ad-id', elementId);

            console.log('Extracted ad:', headline.substring(0, 40));

            results.push({
              company,
              displayUrl,
              headline,
              description,
              landingUrl,
              locationExtension,
              hours,
              ctaButton,
              phone,
              sitelinks: sitelinks.slice(0, 6),
              location: location,
              elementId
            });

          } catch (e) {
            console.error('Error parsing ad block:', e);
          }
        }
      }

      extractAdsFromContainer(topAdsContainer, 'top');
      extractAdsFromContainer(bottomAdsContainer, 'bottom');

      console.log('Total ads extracted:', results.length);
      return results;
    });

    console.log(`Found ${adData.length} sponsored ads`);
    onProgress?.({ status: 'found', count: adData.length });

    // Extract detected location from Google's search results
    console.log('Extracting detected location...');
    const detectedLocation = await page.evaluate(() => {
      // Method 1: Look for "Results for [Location]" text
      const bodyText = document.body.innerText;
      const resultsForMatch = bodyText.match(/Results for\s+([^\n·]+)/i);
      if (resultsForMatch) {
        return resultsForMatch[1].trim();
      }

      // Method 2: Look for location element near search box
      const locSpan = document.querySelector('[data-local-attribute="d3ph"]');
      if (locSpan) {
        return locSpan.textContent.trim();
      }

      // Method 3: Look for location in the sidebar or footer
      const locationElements = document.querySelectorAll('[data-attrid*="location"], .uMdZh, #Wprf1b');
      for (const el of locationElements) {
        const text = el.textContent?.trim();
        if (text && text.length > 2 && text.length < 100) {
          return text;
        }
      }

      // Method 4: Check for "near [location]" in result snippets
      const nearMatch = bodyText.match(/near\s+([A-Z][a-zA-Z\s,]+(?:,\s*[A-Z]{2})?)/);
      if (nearMatch) {
        return nearMatch[1].trim();
      }

      return null;
    });

    if (detectedLocation) {
      console.log(`Detected location: ${detectedLocation}`);
      onProgress?.({ status: 'location_detected', location: detectedLocation });
    }

    // Take screenshots for each ad
    const screenshotDir = getScreenshotDir();
    const processedAds = [];

    for (let i = 0; i < adData.length; i++) {
      const ad = adData[i];
      const position = i + 1;

      console.log(`Processing ad ${position}: ${ad.headline.substring(0, 40)}...`);
      onProgress?.({ status: 'screenshot', position, total: adData.length, headline: ad.headline });

      let adScreenshot = null;
      let landingScreenshot = null;

      try {
        // Screenshot A: Ad on SERP
        const adElement = await page.$(`[data-ad-id="${ad.elementId}"]`);
        if (adElement) {
          const adFilename = generateScreenshotFilename(keyword, position, 'ad');
          const adPath = path.join(screenshotDir, adFilename);

          // Scroll element into view
          await page.evaluate(el => el.scrollIntoView({ behavior: 'instant', block: 'center' }), adElement);
          await delay(300);

          await adElement.screenshot({ path: adPath });
          adScreenshot = adFilename;
          console.log(`  Ad screenshot saved: ${adFilename}`);
        }
      } catch (e) {
        console.error(`  Failed to take ad screenshot:`, e.message);
      }

      try {
        // Screenshot B: Landing page - BUT skip blocked domains!
        if (isBlockedDomain(ad.landingUrl) || isBlockedDomain(ad.displayUrl)) {
          console.log(`  SKIPPING landing page (blocked domain): ${ad.displayUrl}`);
          onProgress?.({ status: 'blocked_domain', domain: ad.displayUrl, message: 'Skipped - blocked domain' });
        } else {
          const landingFilename = generateScreenshotFilename(keyword, position, 'landing');
          const landingPath = path.join(screenshotDir, landingFilename);

          // Open landing page in new tab
          const landingPage = await browser.newPage();
          try {
            // First, navigate but check the final URL before waiting
            const response = await landingPage.goto(ad.landingUrl, {
              waitUntil: 'domcontentloaded',
              timeout: 30000
            });

            // Check if the FINAL URL (after redirects) is blocked
            const finalUrl = landingPage.url();
            if (isBlockedDomain(finalUrl)) {
              console.log(`  SKIPPING landing page (blocked after redirect): ${finalUrl}`);
              onProgress?.({ status: 'blocked_domain', domain: finalUrl, message: 'Skipped - blocked domain (after redirect)' });
              await landingPage.close();
              continue;
            }

            // Wait for full load and take screenshot
            await landingPage.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
            await delay(1000);

            // Take full page screenshot
            await landingPage.screenshot({
              path: landingPath,
              fullPage: true
            });
            landingScreenshot = landingFilename;
            console.log(`  Landing screenshot saved: ${landingFilename}`);
          } catch (e) {
            console.error(`  Failed to load landing page:`, e.message);
          } finally {
            try { await landingPage.close(); } catch (e) {}
          }
        }
      } catch (e) {
        console.error(`  Failed to take landing screenshot:`, e.message);
      }

      processedAds.push({
        position,
        company: ad.company || extractCompanyName(ad.headline),
        headline: ad.headline,
        description: ad.description,
        displayUrl: ad.displayUrl,
        landingUrl: ad.landingUrl,
        locationExtension: ad.locationExtension || '',
        hours: ad.hours || '',
        ctaButton: ad.ctaButton || '',
        phone: ad.phone || '',
        sitelinks: ad.sitelinks || [],
        adLocation: ad.location,
        adScreenshot,
        landingScreenshot,
        adType: 'ppc_ad',
        source: 'chrome_scrape'
      });
    }

    return { ads: processedAds, captcha: false, detectedLocation };

  } catch (error) {
    console.error('Scraper error:', error.message);
    throw error;
  } finally {
    // Close the tab we created (but keep the browser running)
    if (page) {
      try {
        await page.close();
        console.log('Closed search tab');
      } catch (e) {}
    }
  }
}

function extractCompanyName(headline) {
  if (!headline) return '';
  return headline.split('|')[0].split('-')[0].split('–')[0].trim();
}

// Geocode address using Mapbox (for reference/display purposes)
async function geocodeForScraper(address) {
  const mapboxToken = process.env.MAPBOX_TOKEN;

  if (!mapboxToken) {
    throw new Error('MAPBOX_TOKEN not configured');
  }

  const response = await axios.get(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json`,
    {
      params: {
        access_token: mapboxToken,
        country: 'us',
        limit: 1
      }
    }
  );

  if (response.data.features && response.data.features.length > 0) {
    const [longitude, latitude] = response.data.features[0].center;
    return { latitude, longitude, placeName: response.data.features[0].place_name };
  }

  throw new Error('Could not geocode address');
}

module.exports = {
  scrapeGoogleAds,
  checkChromeConnection,
  connectToChrome,
  disconnectFromChrome,
  geocodeForScraper,
  closeBrowser: disconnectFromChrome // Alias for compatibility
};
