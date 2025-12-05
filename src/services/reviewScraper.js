// src/services/reviewScraper.js
// Scrape reviews directly from Google Maps using Chrome browser

const puppeteer = require('puppeteer-core');

let browser = null;

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Connect to user's Chrome browser
async function connectToChrome() {
  if (browser && browser.isConnected()) {
    return browser;
  }

  try {
    browser = await puppeteer.connect({
      browserURL: 'http://127.0.0.1:9222',
      defaultViewport: null
    });
    console.log('Connected to Chrome for review scraping');
    return browser;
  } catch (error) {
    throw new Error('Cannot connect to Chrome. Make sure Chrome is running with --remote-debugging-port=9222');
  }
}

// Scrape reviews from Google Maps URL
async function scrapeGoogleMapsReviews(googleMapsUrl, options = {}) {
  const { maxReviews = 500, onProgress } = options;

  console.log('=== SCRAPING GOOGLE MAPS REVIEWS ===');
  console.log('URL:', googleMapsUrl);
  console.log('Max reviews:', maxReviews);

  const browser = await connectToChrome();
  const page = await browser.newPage();

  try {
    onProgress?.({ status: 'navigating', message: 'Opening Google Maps page...' });

    // Navigate to the Google Maps URL
    await page.goto(googleMapsUrl, { waitUntil: 'networkidle2', timeout: 30000 });
    await delay(3000);

    // Get business name
    let businessName = 'Unknown Business';
    try {
      businessName = await page.$eval('h1', el => el.textContent.trim());
      console.log('Business name:', businessName);
    } catch (e) {
      console.log('Could not get business name');
    }

    onProgress?.({ status: 'finding_reviews', message: `Found: ${businessName}` });

    // CRITICAL: Click on "More reviews" link to open the full reviews panel
    console.log('Looking for "More reviews" link...');

    const moreReviewsClicked = await page.evaluate(() => {
      // Look for "More reviews (X)" link
      const allLinks = document.querySelectorAll('button, a, span');
      for (const el of allLinks) {
        const text = el.textContent || '';
        if (text.match(/more reviews/i) || text.match(/\d+\s*reviews/i)) {
          console.log('Found reviews link:', text);
          el.click();
          return text;
        }
      }

      // Also try aria-labels
      const reviewButtons = document.querySelectorAll('[aria-label*="review"]');
      for (const btn of reviewButtons) {
        const label = btn.getAttribute('aria-label') || '';
        if (label.match(/\d+\s*reviews/i)) {
          console.log('Found reviews button:', label);
          btn.click();
          return label;
        }
      }

      return null;
    });

    if (moreReviewsClicked) {
      console.log('Clicked on:', moreReviewsClicked);
      await delay(3000); // Wait for reviews panel to load
    } else {
      console.log('Could not find "More reviews" link, trying other methods...');

      // Try clicking the reviews tab
      const reviewsTabSelectors = [
        'button[data-tab-index="1"]',
        '[role="tab"]:nth-child(2)',
        'button[aria-label*="Reviews"]'
      ];

      for (const selector of reviewsTabSelectors) {
        try {
          const tab = await page.$(selector);
          if (tab) {
            await tab.click();
            console.log('Clicked reviews tab:', selector);
            await delay(2000);
            break;
          }
        } catch (e) {}
      }
    }

    onProgress?.({ status: 'scrolling', message: 'Loading all reviews...' });

    // Wait for reviews panel to fully load - increased delay
    await delay(4000);

    // Now find the scrollable reviews container in the panel
    console.log('Looking for scrollable reviews panel...');

    const panelInfo = await page.evaluate(() => {
      // The reviews panel is typically a scrollable div with class m6QErb
      // Look for the one that contains review elements
      const containers = document.querySelectorAll('div.m6QErb, div.DxyBCb, div[role="main"]');
      let bestContainer = null;
      let maxReviews = 0;

      for (const container of containers) {
        const reviews = container.querySelectorAll('.jftiEf');
        if (reviews.length > maxReviews && container.scrollHeight > container.clientHeight) {
          maxReviews = reviews.length;
          bestContainer = container;
        }
      }

      if (bestContainer) {
        bestContainer.setAttribute('data-scroll-target', 'true');
        return {
          found: true,
          reviewCount: maxReviews,
          scrollHeight: bestContainer.scrollHeight,
          clientHeight: bestContainer.clientHeight
        };
      }

      return { found: false, reviewCount: 0 };
    });

    console.log('Panel info:', panelInfo);

    // Scroll to load ALL reviews
    let noNewReviewsCount = 0;
    let lastUniqueCount = 0;
    let scrollIteration = 0;

    console.log('Starting to scroll and load all reviews...');

    while (noNewReviewsCount < 3) {
      scrollIteration++;

      // Count unique reviews and scroll
      const result = await page.evaluate(() => {
        // Count unique reviews
        const reviewElements = document.querySelectorAll('.jftiEf');
        const seen = new Set();

        reviewElements.forEach(el => {
          const nameEl = el.querySelector('.d4r55');
          const name = nameEl ? nameEl.textContent.trim() : 'Anonymous';
          const dateEl = el.querySelector('.rsqaWe');
          const date = dateEl ? dateEl.textContent.trim() : '';
          const textEl = el.querySelector('.wiI7pd');
          const text = textEl ? textEl.textContent.trim().substring(0, 50) : '';
          const key = `${name}|${date}|${text}`.toLowerCase();
          seen.add(key);
        });

        // Find ALL scrollable containers and scroll them
        let scrolled = false;

        // Try multiple selectors for the scrollable container
        const selectors = [
          'div[data-scroll-target="true"]',
          'div.m6QErb.DxyBCb.kA9KIf.dS8AEf',
          'div.m6QErb.DxyBCb.kA9KIf',
          'div.m6QErb.DxyBCb',
          'div.m6QErb[aria-label]',
          'div[role="main"] div.m6QErb'
        ];

        for (const selector of selectors) {
          const container = document.querySelector(selector);
          if (container && container.scrollHeight > container.clientHeight) {
            const prevScroll = container.scrollTop;
            container.scrollTop = container.scrollHeight;
            if (container.scrollTop > prevScroll) {
              scrolled = true;
              break;
            }
          }
        }

        // If still not scrolled, try ALL m6QErb containers
        if (!scrolled) {
          const allContainers = document.querySelectorAll('div.m6QErb');
          for (const c of allContainers) {
            if (c.scrollHeight > c.clientHeight + 100) {
              const prevScroll = c.scrollTop;
              c.scrollTop = c.scrollHeight;
              if (c.scrollTop > prevScroll) {
                scrolled = true;
              }
            }
          }
        }

        return {
          uniqueCount: seen.size,
          scrolled: scrolled,
          totalElements: reviewElements.length
        };
      });

      console.log(`Scroll ${scrollIteration}: ${result.uniqueCount} unique reviews (${result.totalElements} elements), scrolled: ${result.scrolled}`);
      onProgress?.({ status: 'scrolling', message: `Loading reviews... (${result.uniqueCount} found)` });

      // Check if we've hit the max limit
      if (result.uniqueCount >= maxReviews) {
        console.log(`Reached max reviews limit (${maxReviews})`);
        break;
      }

      // Check if we got new reviews
      if (result.uniqueCount === lastUniqueCount) {
        noNewReviewsCount++;
        console.log(`No new reviews loaded (attempt ${noNewReviewsCount}/3)`);
      } else {
        noNewReviewsCount = 0; // Reset counter when we find new reviews
      }

      lastUniqueCount = result.uniqueCount;

      // Wait for new reviews to load
      await delay(2000);
    }

    console.log('Finished scrolling. Total iterations:', scrollIteration);
    console.log('Extracting reviews...');
    onProgress?.({ status: 'extracting', message: 'Extracting review data...' });

    // First, expand all "More" buttons to get full review text
    await page.evaluate(() => {
      const moreButtons = document.querySelectorAll('button.w8nwRe, button.M77dve');
      moreButtons.forEach(btn => {
        try { btn.click(); } catch(e) {}
      });
    });
    await delay(1000);

    // Extract all reviews with deduplication
    const reviews = await page.evaluate((maxLimit) => {
      const reviewElements = document.querySelectorAll('.jftiEf');
      const extractedReviews = [];
      const seenKeys = new Set();

      console.log('Extracting from', reviewElements.length, 'review elements');

      reviewElements.forEach((el, index) => {
        try {
          // Get reviewer name
          const nameEl = el.querySelector('.d4r55');
          const reviewerName = nameEl ? nameEl.textContent.trim() : 'Anonymous';

          // Get star rating from aria-label
          let starRating = 0;
          const starsEl = el.querySelector('.kvMYJc');
          if (starsEl) {
            const ariaLabel = starsEl.getAttribute('aria-label') || '';
            const match = ariaLabel.match(/(\d)/);
            if (match) {
              starRating = parseInt(match[1]);
            }
          }

          // Get review text
          const textEl = el.querySelector('.wiI7pd');
          const reviewText = textEl ? textEl.textContent.trim() : '';

          // Get review date
          const dateEl = el.querySelector('.rsqaWe');
          const reviewDate = dateEl ? dateEl.textContent.trim() : '';

          // Get owner response if exists
          let ownerResponse = '';
          const responseContainer = el.querySelector('.CDe7pd');
          if (responseContainer) {
            const responseText = responseContainer.querySelector('.wiI7pd');
            ownerResponse = responseText ? responseText.textContent.trim() : '';
          }

          // Get profile photo URL
          let profilePhoto = '';
          const photoEl = el.querySelector('img.NBa7we');
          if (photoEl) {
            profilePhoto = photoEl.src;
          }

          // Create deduplication key
          const dedupeKey = `${reviewerName}|${reviewDate}|${reviewText.substring(0, 50)}`.toLowerCase();

          // Only add if we haven't seen this review before
          if (!seenKeys.has(dedupeKey) && (reviewerName !== 'Anonymous' || reviewText || starRating > 0)) {
            seenKeys.add(dedupeKey);

            if (extractedReviews.length < maxLimit) {
              extractedReviews.push({
                reviewId: `maps-${Date.now()}-${extractedReviews.length}`,
                reviewer: {
                  displayName: reviewerName,
                  profilePhotoUrl: profilePhoto
                },
                starRating: starRating,
                comment: reviewText,
                createTime: reviewDate,
                ownerResponse: ownerResponse
              });
            }
          }
        } catch (e) {
          console.error('Error extracting review:', e);
        }
      });

      return extractedReviews;
    }, maxReviews);

    console.log(`=== EXTRACTION COMPLETE ===`);
    console.log(`Total unique reviews extracted: ${reviews.length}`);

    // Close the page
    await page.close();

    onProgress?.({ status: 'complete', message: `Scraped ${reviews.length} unique reviews` });

    return {
      businessName,
      totalReviews: reviews.length,
      reviews,
      scrapedAt: new Date().toISOString()
    };

  } catch (error) {
    console.error('Error scraping reviews:', error.message);
    await page.close().catch(() => {});
    throw error;
  }
}

// Disconnect from Chrome
async function disconnectFromChrome() {
  if (browser) {
    browser.disconnect();
    browser = null;
  }
}

module.exports = {
  scrapeGoogleMapsReviews,
  connectToChrome,
  disconnectFromChrome
};
