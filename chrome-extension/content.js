// content.js - Extract PPC ads from Google search results
(function() {
  'use strict';

  // Extract ads when page loads and store them
  let extractedAds = [];
  let searchQuery = '';
  let searchLocation = '';

  // Get search query from URL
  function getSearchQuery() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('q') || '';
  }

  // Try to detect location from Google's location indicator
  function detectLocation() {
    // Google sometimes shows location near search box or in settings
    const locationIndicators = [
      document.querySelector('[data-ved] .gws-localplaces__latitude'),
      document.querySelector('.uul5d'), // Location indicator
      document.querySelector('[data-async-context*="location"]')
    ];

    for (const el of locationIndicators) {
      if (el && el.textContent) {
        return el.textContent.trim();
      }
    }

    // Check URL for location params
    const urlParams = new URLSearchParams(window.location.search);
    const nearParam = urlParams.get('near');
    if (nearParam) return nearParam;

    return 'Unknown Location';
  }

  // Check if an element contains ONLY "Sponsored" (PPC ad marker)
  // NOT "Sponsored · Roofing companies" (local services)
  function isPPCAdMarker(element) {
    const text = element.textContent?.trim() || '';
    // Must be exactly "Sponsored" or "Ad" - not followed by other content
    return text === 'Sponsored' || text === 'Ad' || text === 'Ads';
  }

  // Check if this is a local services ad (we want to SKIP these)
  function isLocalServicesAd(container) {
    const text = container.textContent || '';
    // Local services ads have "Sponsored · [Category]" format
    // They also often have "Google Screened" or star ratings prominently
    const localIndicators = [
      /Sponsored\s*·\s*\w+/i,  // "Sponsored · Roofing companies"
      /Google (Screened|Guaranteed)/i,
      /License #/i,
      /years in business/i
    ];

    // Check if container has the local services structure
    const hasLocalFormat = localIndicators.some(pattern => pattern.test(text));

    // Also check for specific local services container classes
    const isLocalContainer = container.closest('[data-hveid]')?.querySelector('.gws-localplaces');

    return hasLocalFormat || isLocalContainer;
  }

  // Extract data from a single ad container
  function extractAdData(adContainer, position) {
    try {
      // Skip if this looks like a local services ad
      if (isLocalServicesAd(adContainer)) {
        return null;
      }

      const ad = {
        position: position,
        headline: '',
        description: '',
        displayUrl: '',
        landingUrl: '',
        sitelinks: [],
        phone: '',
        businessInfo: '',
        capturedAt: new Date().toISOString(),
        searchQuery: searchQuery,
        location: searchLocation
      };

      // Find headline - usually the main clickable link with large text
      const headlineSelectors = [
        'h3', // Standard headline tag
        '[role="heading"]',
        'a[data-rw] > div:first-child',
        '.cfxYMc', // Ad headline class
      ];

      for (const selector of headlineSelectors) {
        const headlineEl = adContainer.querySelector(selector);
        if (headlineEl) {
          ad.headline = headlineEl.textContent?.trim() || '';
          if (ad.headline) break;
        }
      }

      // Find landing URL from the main ad link
      const mainLink = adContainer.querySelector('a[href*="aclk"], a[data-rw], a[href^="http"]');
      if (mainLink) {
        ad.landingUrl = mainLink.href || '';
      }

      // Find display URL (the visible URL shown in the ad)
      const displayUrlSelectors = [
        '[data-dtld]', // Display URL container
        'cite',
        '.ads-visurl cite',
        'span[role="text"] > span'
      ];

      for (const selector of displayUrlSelectors) {
        const displayEl = adContainer.querySelector(selector);
        if (displayEl) {
          const urlText = displayEl.textContent?.trim() || '';
          if (urlText && (urlText.includes('.') || urlText.includes('http'))) {
            ad.displayUrl = urlText;
            break;
          }
        }
      }

      // Find description - longer text content
      const allText = adContainer.querySelectorAll('div, span');
      for (const el of allText) {
        const text = el.textContent?.trim() || '';
        // Description is usually 50+ chars, not the headline, not the URL
        if (text.length > 50 &&
            text !== ad.headline &&
            !text.includes(ad.displayUrl) &&
            !text.includes('Sponsored') &&
            !text.startsWith('http')) {
          // Make sure it's not a parent containing child text
          if (el.children.length === 0 || el.querySelector('br')) {
            ad.description = text.substring(0, 300);
            break;
          }
        }
      }

      // Find sitelinks
      const sitelinkContainer = adContainer.querySelector('[data-sitelinks], .MUxGbd');
      if (sitelinkContainer) {
        const links = sitelinkContainer.querySelectorAll('a[href*="aclk"]');
        links.forEach(link => {
          const title = link.textContent?.trim();
          if (title && title !== ad.headline && title.length < 50) {
            ad.sitelinks.push({
              title: title,
              url: link.href || ''
            });
          }
        });
      }

      // Look for phone number
      const phonePattern = /(\+?1?\s*[-.]?\s*\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/;
      const containerText = adContainer.textContent || '';
      const phoneMatch = containerText.match(phonePattern);
      if (phoneMatch) {
        ad.phone = phoneMatch[1].trim();
      }

      // Look for business info (hours, rating, etc.)
      const businessInfoPatterns = [
        /Open\s*[·:]\s*[^·]+/i,
        /\d+\.\d\s*\(\d+.*?\)/,  // Rating pattern
        /Mon-\w+\s*\d+/i  // Hours pattern
      ];

      for (const pattern of businessInfoPatterns) {
        const match = containerText.match(pattern);
        if (match) {
          ad.businessInfo = match[0].trim();
          break;
        }
      }

      // Only return if we got meaningful data
      if (ad.headline || ad.landingUrl || ad.displayUrl) {
        return ad;
      }

      return null;
    } catch (error) {
      console.error('Error extracting ad data:', error);
      return null;
    }
  }

  // Main function to find and extract all PPC ads
  function extractAllAds() {
    searchQuery = getSearchQuery();
    searchLocation = detectLocation();
    extractedAds = [];

    console.log('[Ad Tracker] Scanning for PPC ads...');
    console.log('[Ad Tracker] Search query:', searchQuery);

    // Method 1: Find top ads container (#tads)
    const topAdsContainer = document.getElementById('tads');
    if (topAdsContainer) {
      console.log('[Ad Tracker] Found top ads container');
      const adDivs = topAdsContainer.querySelectorAll(':scope > div');
      adDivs.forEach((div, index) => {
        const ad = extractAdData(div, extractedAds.length + 1);
        if (ad) extractedAds.push(ad);
      });
    }

    // Method 2: Find bottom ads container (#tadsb)
    const bottomAdsContainer = document.getElementById('tadsb');
    if (bottomAdsContainer) {
      console.log('[Ad Tracker] Found bottom ads container');
      const adDivs = bottomAdsContainer.querySelectorAll(':scope > div');
      adDivs.forEach((div, index) => {
        const ad = extractAdData(div, extractedAds.length + 1);
        if (ad) extractedAds.push(ad);
      });
    }

    // Method 3: Find by "Sponsored" label (backup method)
    if (extractedAds.length === 0) {
      console.log('[Ad Tracker] Using fallback method - searching for Sponsored labels');

      // Find all elements that might be ad markers
      const allElements = document.querySelectorAll('span, div');
      const processedContainers = new Set();

      allElements.forEach(el => {
        if (isPPCAdMarker(el)) {
          // Walk up to find the ad container
          let parent = el.parentElement;
          for (let i = 0; i < 15 && parent; i++) {
            // Check if this container has ad links
            const hasAdLink = parent.querySelector('a[href*="aclk"], a[data-rw]');
            if (hasAdLink && !processedContainers.has(parent)) {
              // Make sure it's not a local services ad
              if (!isLocalServicesAd(parent)) {
                processedContainers.add(parent);
                const ad = extractAdData(parent, extractedAds.length + 1);
                if (ad) {
                  extractedAds.push(ad);
                }
              }
              break;
            }
            parent = parent.parentElement;
          }
        }
      });
    }

    // Re-number positions
    extractedAds.forEach((ad, index) => {
      ad.position = index + 1;
    });

    console.log(`[Ad Tracker] Found ${extractedAds.length} PPC ads`);

    // Store in chrome storage for popup access
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.set({
        currentAds: extractedAds,
        searchQuery: searchQuery,
        searchLocation: searchLocation,
        capturedAt: new Date().toISOString(),
        pageUrl: window.location.href
      });
    }

    // Notify background script
    if (typeof chrome !== 'undefined' && chrome.runtime) {
      chrome.runtime.sendMessage({
        type: 'ADS_EXTRACTED',
        ads: extractedAds,
        searchQuery: searchQuery,
        location: searchLocation
      });
    }

    // Add visual indicator to page
    showAdCount(extractedAds.length);

    return extractedAds;
  }

  // Show floating badge with ad count
  function showAdCount(count) {
    // Remove existing badge
    const existing = document.getElementById('ad-tracker-badge');
    if (existing) existing.remove();

    if (count === 0) return;

    const badge = document.createElement('div');
    badge.id = 'ad-tracker-badge';
    badge.innerHTML = `
      <span class="count">${count}</span>
      <span class="label">PPC Ads</span>
    `;
    document.body.appendChild(badge);
  }

  // Listen for messages from popup
  if (typeof chrome !== 'undefined' && chrome.runtime) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'GET_ADS') {
        // Re-extract to get fresh data
        const ads = extractAllAds();
        sendResponse({ ads: ads, query: searchQuery, location: searchLocation });
      } else if (message.type === 'REFRESH_ADS') {
        const ads = extractAllAds();
        sendResponse({ ads: ads });
      }
      return true; // Keep channel open for async response
    });
  }

  // Run extraction on page load
  if (document.readyState === 'complete') {
    setTimeout(extractAllAds, 500); // Small delay to ensure dynamic content loads
  } else {
    window.addEventListener('load', () => {
      setTimeout(extractAllAds, 500);
    });
  }

  // Also watch for dynamic updates (Google sometimes loads results dynamically)
  const observer = new MutationObserver((mutations) => {
    // Debounce - only re-extract if significant changes
    let shouldReextract = false;
    for (const mutation of mutations) {
      if (mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1 && (node.id === 'tads' || node.id === 'tadsb' || node.querySelector?.('#tads, #tadsb'))) {
            shouldReextract = true;
            break;
          }
        }
      }
      if (shouldReextract) break;
    }

    if (shouldReextract) {
      setTimeout(extractAllAds, 300);
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

})();
