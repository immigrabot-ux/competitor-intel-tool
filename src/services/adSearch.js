// src/services/adSearch.js
const { searchAds, searchAdsByLocation, searchAdsWithVariations } = require('./serper');
const { scrapeGoogleAds, checkChromeConnection, disconnectFromChrome } = require('./scraper');
const { takeScreenshot, generateFilename, closeBrowser: closeScreenshotBrowser } = require('./screenshot');
const { appendToExcel, createKeywordSpreadsheet } = require('./excel');
const { geocodeAddress } = require('./geocode');

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Search method configuration
const SEARCH_METHOD = {
  CHROME: 'chrome',        // Connect to user's Chrome (most accurate, no CAPTCHA)
  SERPER: 'serper',        // SerpAPI (faster, may miss some ads)
  HYBRID: 'hybrid'         // Try Chrome first, fall back to Serper
};

// Default to Chrome mode (user's browser)
let currentMethod = SEARCH_METHOD.CHROME;

function setSearchMethod(method) {
  if (Object.values(SEARCH_METHOD).includes(method)) {
    currentMethod = method;
    console.log(`Search method set to: ${method}`);
  }
}

function getSearchMethod() {
  return currentMethod;
}

// Check Chrome connection status
async function getChromeStatus() {
  return await checkChromeConnection();
}

// Search using Chrome browser (connected via remote debugging)
async function runChromeSearch(keyword, onProgress) {
  const allResults = [];

  onProgress?.({ status: 'connecting', message: 'Connecting to Chrome...' });

  try {
    const result = await scrapeGoogleAds(keyword, { onProgress });

    if (result.captcha) {
      onProgress?.({ status: 'captcha_timeout', message: 'CAPTCHA was not solved' });
      return allResults;
    }

    for (const ad of result.ads) {
      onProgress?.({
        status: 'found_ad',
        position: ad.position,
        company: ad.company
      });

      // Take screenshot of landing page
      let screenshotFile = null;
      try {
        const filename = generateFilename(keyword, ad.position, ad.displayUrl);
        screenshotFile = await takeScreenshot(ad.landingUrl, filename);
      } catch (screenshotError) {
        console.error(`Screenshot failed for ${ad.landingUrl}:`, screenshotError.message);
      }

      allResults.push({
        keyword,
        location: 'User browser location',
        ...ad,
        screenshotFile
      });
    }

  } catch (error) {
    console.error(`Chrome search error:`, error.message);
    onProgress?.({ status: 'error', error: error.message });
    throw error;
  }

  return allResults;
}

// Batch search multiple keywords using Chrome with live location support
async function runBatchSearch(keywords, options = {}) {
  const { useLiveLocation = false, address = null, onProgress } = options;

  const allResults = [];
  const errors = [];
  let detectedLocation = null;
  let coordinates = null;

  console.log(`Starting batch search with ${keywords.length} keywords`);
  console.log(`Use live location: ${useLiveLocation}, Address: ${address}`);

  // If custom address provided, geocode it to get GPS coordinates for spoofing
  if (!useLiveLocation && address) {
    try {
      onProgress?.({ status: 'geocoding', message: `Looking up coordinates for "${address}"...` });
      const geoResult = await geocodeAddress(address);
      coordinates = { latitude: geoResult.lat, longitude: geoResult.lng };
      detectedLocation = geoResult.displayName || address;
      console.log(`Geocoded "${address}" to: ${coordinates.latitude}, ${coordinates.longitude}`);
      onProgress?.({ status: 'location_resolved', location: detectedLocation, coordinates });
    } catch (geoError) {
      console.error(`Failed to geocode address "${address}":`, geoError.message);
      onProgress?.({ status: 'geocode_error', message: `Could not find coordinates for "${address}". Using live location instead.` });
      // Fall back to live location if geocoding fails
    }
  }

  for (let i = 0; i < keywords.length; i++) {
    const keyword = keywords[i].trim();
    if (!keyword) continue;

    onProgress?.({
      status: 'batch_progress',
      current: i + 1,
      total: keywords.length,
      keyword
    });

    try {
      // Use Chrome scraper - with spoofed location if coordinates available
      const scraperOptions = {
        onProgress: (progress) => {
          onProgress?.({ ...progress, batchIndex: i + 1, batchTotal: keywords.length });
        }
      };

      // Add coordinates for GPS spoofing if we have them
      if (coordinates) {
        scraperOptions.latitude = coordinates.latitude;
        scraperOptions.longitude = coordinates.longitude;
      }

      const result = await scrapeGoogleAds(keyword, scraperOptions);

      if (result.captcha) {
        errors.push({ keyword, error: 'CAPTCHA timeout' });
        onProgress?.({ status: 'keyword_error', keyword, error: 'CAPTCHA timeout' });
        continue;
      }

      // Capture detected location from first search (for live location mode)
      if (useLiveLocation && !detectedLocation && result.detectedLocation) {
        detectedLocation = result.detectedLocation;
        console.log(`Detected location: ${detectedLocation}`);
        onProgress?.({ status: 'location_detected', location: detectedLocation });
      }

      // Collect ads for this keyword
      const keywordLocation = detectedLocation || (useLiveLocation ? 'Live Location' : address) || 'Unknown';
      const keywordResults = [];

      for (const ad of result.ads) {
        onProgress?.({
          status: 'found_ad',
          position: ad.position,
          company: ad.company,
          batchIndex: i + 1,
          batchTotal: keywords.length
        });

        const adData = {
          keyword,
          location: keywordLocation,
          searchAddress: !useLiveLocation ? address : undefined,
          ...ad
        };

        keywordResults.push(adData);
        allResults.push(adData);
      }

      // Save spreadsheet for THIS keyword immediately
      if (keywordResults.length > 0) {
        onProgress?.({ status: 'saving', message: `Saving spreadsheet for "${keyword}"...` });
        try {
          const filepath = await createKeywordSpreadsheet(keyword, keywordLocation, keywordResults);
          console.log(`Saved ${keywordResults.length} ads for "${keyword}" to: ${filepath}`);
          onProgress?.({ status: 'saved', keyword, filepath, count: keywordResults.length });
        } catch (excelError) {
          console.error(`Error saving spreadsheet for "${keyword}":`, excelError.message);
        }
      }

      // Random delay 10-15 seconds between searches (more human-like)
      if (i < keywords.length - 1) {
        const delayMs = 10000 + Math.random() * 5000; // 10-15 seconds
        const delaySec = Math.round(delayMs / 1000);
        onProgress?.({ status: 'waiting', message: `Waiting ${delaySec}s before next search...`, delaySeconds: delaySec });
        await delay(delayMs);
      }
    } catch (error) {
      console.error(`Error searching "${keyword}":`, error.message);
      errors.push({ keyword, error: error.message });
      onProgress?.({ status: 'keyword_error', keyword, error: error.message });
    }
  }

  // Also save combined spreadsheet with all results (optional, for reference)
  if (allResults.length > 0) {
    onProgress?.({ status: 'saving', message: 'Saving combined Excel...' });
    try {
      await appendToExcel(allResults);
      console.log(`Saved ${allResults.length} total ads to combined Excel`);
    } catch (excelError) {
      console.error('Error saving combined Excel:', excelError.message);
    }
  }

  const summary = {
    results: allResults,
    totalKeywords: keywords.length,
    totalAdsFound: allResults.length,
    detectedLocation,
    errors
  };

  onProgress?.({
    status: 'batch_complete',
    ...summary
  });

  console.log(`Batch search complete: ${summary.totalAdsFound} ads from ${summary.totalKeywords} keywords`);

  return summary;
}

// Legacy: Search by state codes (uses Serper)
async function runFullSearch(keyword, states, onProgress) {
  const allResults = [];

  for (let i = 0; i < states.length; i++) {
    const state = states[i];

    if (i > 0) {
      await delay(500);
    }

    onProgress?.({ status: 'searching', state, keyword });

    try {
      console.log(`Searching ${state} for "${keyword}"...`);
      const ads = await searchAds(keyword, state);
      console.log(`Got ${ads.length} ads for ${state}`);

      for (const ad of ads) {
        onProgress?.({
          status: 'found_ad',
          state,
          position: ad.position,
          company: ad.company
        });

        let screenshotFile = null;
        try {
          const filename = generateFilename(keyword, ad.position, ad.displayUrl);
          screenshotFile = await takeScreenshot(ad.landingUrl, filename);
        } catch (screenshotError) {
          console.error(`Screenshot failed for ${ad.landingUrl}:`, screenshotError.message);
        }

        allResults.push({
          keyword,
          location: state,
          ...ad,
          screenshotFile
        });
      }

    } catch (error) {
      console.error(`Error searching ${state}:`, error.message);
      onProgress?.({ status: 'error', state, error: error.message });
    }
  }

  if (allResults.length > 0) {
    onProgress?.({ status: 'saving' });
    try {
      await appendToExcel(allResults);
    } catch (excelError) {
      console.error('Error saving to Excel:', excelError.message);
    }
  }

  onProgress?.({ status: 'complete', totalAds: allResults.length });
  console.log(`Search complete. Total ads found: ${allResults.length}`);

  return allResults;
}

// Main search function - uses configured method
async function runAddressSearch(keyword, address, radiusMiles = null, providedLat = null, providedLng = null, onProgress) {
  const searchMethod = currentMethod;

  console.log(`Search method: ${searchMethod}`);
  onProgress?.({ status: 'starting', method: searchMethod });

  // If Chrome method, use browser scraping
  if (searchMethod === SEARCH_METHOD.CHROME) {
    try {
      const results = await runChromeSearch(keyword, onProgress);

      if (results.length > 0) {
        onProgress?.({ status: 'saving' });
        try {
          await appendToExcel(results);
        } catch (excelError) {
          console.error('Error saving to Excel:', excelError.message);
        }
      }

      onProgress?.({ status: 'complete', totalAds: results.length });
      return results;
    } catch (error) {
      // If Chrome fails, fall back to Serper in hybrid mode
      if (searchMethod === SEARCH_METHOD.HYBRID) {
        console.log('Chrome search failed, falling back to Serper...');
        onProgress?.({ status: 'fallback', message: 'Using Serper API...' });
      } else {
        throw error;
      }
    }
  }

  // Use Serper API
  const allResults = [];
  const locationString = extractLocationFromAddress(address);

  console.log(`Using Serper with location: "${locationString}"`);
  onProgress?.({ status: 'searching', location: locationString, keyword, method: 'serper' });

  try {
    console.log('Using Serper API with multi-keyword search...');
    onProgress?.({ status: 'serper_search', message: 'Using Serper API...' });
    const ads = await searchAdsWithVariations(keyword, locationString);
    console.log(`Serper found ${ads.length} ads`);

    for (const ad of ads) {
      onProgress?.({
        status: 'found_ad',
        location: locationString,
        position: ad.position,
        company: ad.company
      });

      let screenshotFile = null;
      try {
        const filename = generateFilename(keyword, allResults.length + 1, ad.displayUrl);
        screenshotFile = await takeScreenshot(ad.landingUrl, filename);
      } catch (screenshotError) {
        console.error(`Screenshot failed for ${ad.landingUrl}:`, screenshotError.message);
      }

      allResults.push({
        keyword,
        location: locationString,
        searchAddress: address,
        ...ad,
        position: allResults.length + 1,
        screenshotFile
      });
    }
  } catch (serperError) {
    console.error('Serper API failed:', serperError.message);
    onProgress?.({ status: 'error', location: locationString, error: serperError.message });
  }

  // Save to Excel
  if (allResults.length > 0) {
    onProgress?.({ status: 'saving' });
    try {
      await appendToExcel(allResults);
    } catch (excelError) {
      console.error('Error saving to Excel:', excelError.message);
    }
  }

  onProgress?.({ status: 'complete', totalAds: allResults.length });
  console.log(`Search complete. Total ads found: ${allResults.length}`);

  return allResults;
}

// Chrome-only search (explicit)
async function runScraperSearch(keyword, address, onProgress) {
  const results = await runChromeSearch(keyword, onProgress);

  // Add address info to results
  const resultsWithAddress = results.map(r => ({
    ...r,
    searchAddress: address,
    location: address
  }));

  if (resultsWithAddress.length > 0) {
    onProgress?.({ status: 'saving' });
    try {
      await appendToExcel(resultsWithAddress);
    } catch (excelError) {
      console.error('Error saving to Excel:', excelError.message);
    }
  }

  onProgress?.({ status: 'complete', totalAds: resultsWithAddress.length });
  return resultsWithAddress;
}

// Serper API only search
async function runSerperSearch(keyword, address, onProgress) {
  const previousMethod = currentMethod;
  currentMethod = SEARCH_METHOD.SERPER;

  try {
    return await runAddressSearch(keyword, address, null, null, null, onProgress);
  } finally {
    currentMethod = previousMethod;
  }
}

// Extract city, state from a full address for SerpAPI
function extractLocationFromAddress(address) {
  console.log('Raw address from Mapbox:', address);

  // Remove "United States" from the end
  let cleaned = address.replace(/, United States$/i, '').trim();

  const parts = cleaned.split(',').map(p => p.trim());
  console.log('Address parts:', parts);

  if (parts.length >= 3) {
    const city = parts[1];
    let stateWithZip = parts[2];
    const state = stateWithZip.replace(/\d{5}(-\d{4})?/, '').trim();
    const result = `${city}, ${state}`;
    console.log('Extracted location (from full address):', result);
    return result;
  } else if (parts.length === 2) {
    const city = parts[0];
    const state = parts[1].replace(/\d{5}(-\d{4})?/, '').trim();
    const result = `${city}, ${state}`;
    console.log('Extracted location (city, state):', result);
    return result;
  } else {
    console.log('Using address as-is:', cleaned);
    return cleaned;
  }
}

// Cleanup function
async function cleanup() {
  await disconnectFromChrome();
  await closeScreenshotBrowser();
}

module.exports = {
  runFullSearch,
  runAddressSearch,
  runScraperSearch,
  runSerperSearch,
  runChromeSearch,
  runBatchSearch,
  setSearchMethod,
  getSearchMethod,
  getChromeStatus,
  cleanup,
  SEARCH_METHOD
};
