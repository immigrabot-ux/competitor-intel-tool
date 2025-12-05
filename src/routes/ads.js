// src/routes/ads.js
const express = require('express');
const router = express.Router();
const {
  runFullSearch,
  runAddressSearch,
  runScraperSearch,
  runSerperSearch,
  runBatchSearch,
  setSearchMethod,
  getSearchMethod,
  cleanup,
  SEARCH_METHOD
} = require('../services/adSearch');

// POST /api/ads/search - Search by states (legacy)
router.post('/search', async (req, res) => {
  const { keyword, states } = req.body;

  if (!keyword) {
    return res.status(400).json({ error: 'Keyword is required' });
  }

  const selectedStates = states || ['RI', 'MA', 'CT', 'NH', 'NJ'];

  try {
    const results = await runFullSearch(keyword, selectedStates);
    res.json({
      success: true,
      keyword,
      states: selectedStates,
      totalAds: results.length,
      results
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/ads/search-by-address - Search by address with radius
router.post('/search-by-address', async (req, res) => {
  const { keyword, address, radius, lat, lng } = req.body;

  if (!keyword) {
    return res.status(400).json({ error: 'Keyword is required' });
  }

  if (!address) {
    return res.status(400).json({ error: 'Address is required' });
  }

  const radiusMiles = radius || 25; // Default 25 mile radius

  try {
    // Pass lat/lng if available (from Mapbox frontend geocoding)
    const results = await runAddressSearch(keyword, address, radiusMiles, lat, lng);
    res.json({
      success: true,
      keyword,
      address,
      radius: radiusMiles,
      totalAds: results.length,
      results
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/ads/search-batch - Batch search multiple keywords with live location support
router.post('/search-batch', async (req, res) => {
  const { keywords, address, useLiveLocation } = req.body;

  if (!keywords || !Array.isArray(keywords) || keywords.length === 0) {
    return res.status(400).json({ error: 'Keywords array is required' });
  }

  // Filter out empty keywords
  const cleanKeywords = keywords.map(k => k.trim()).filter(k => k);
  if (cleanKeywords.length === 0) {
    return res.status(400).json({ error: 'At least one valid keyword is required' });
  }

  if (!useLiveLocation && !address) {
    return res.status(400).json({ error: 'Address is required when not using live location' });
  }

  console.log(`Batch search request: ${cleanKeywords.length} keywords, useLiveLocation: ${useLiveLocation}`);

  try {
    const result = await runBatchSearch(cleanKeywords, {
      useLiveLocation: !!useLiveLocation,
      address,
      onProgress: (progress) => {
        console.log('Batch progress:', JSON.stringify(progress));
      }
    });

    res.json({
      success: true,
      totalKeywords: result.totalKeywords,
      totalAdsFound: result.totalAdsFound,
      detectedLocation: result.detectedLocation,
      errors: result.errors,
      results: result.results
    });
  } catch (error) {
    console.error('Batch search error:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/ads/locations
router.get('/locations', (req, res) => {
  res.json({
    locations: [
      { code: 'RI', name: 'Rhode Island' },
      { code: 'MA', name: 'Massachusetts' },
      { code: 'CT', name: 'Connecticut' },
      { code: 'NH', name: 'New Hampshire' },
      { code: 'NJ', name: 'New Jersey' }
    ]
  });
});

// GET /api/ads/search-method - Get current search method
router.get('/search-method', (req, res) => {
  res.json({
    currentMethod: getSearchMethod(),
    availableMethods: Object.values(SEARCH_METHOD)
  });
});

// POST /api/ads/search-method - Set search method
router.post('/search-method', (req, res) => {
  const { method } = req.body;

  if (!method || !Object.values(SEARCH_METHOD).includes(method)) {
    return res.status(400).json({
      error: `Invalid method. Must be one of: ${Object.values(SEARCH_METHOD).join(', ')}`
    });
  }

  setSearchMethod(method);
  res.json({
    success: true,
    currentMethod: getSearchMethod()
  });
});

// POST /api/ads/search-scraper - Force browser scraper search
router.post('/search-scraper', async (req, res) => {
  const { keyword, address, lat, lng } = req.body;

  if (!keyword) {
    return res.status(400).json({ error: 'Keyword is required' });
  }

  if (!address) {
    return res.status(400).json({ error: 'Address is required' });
  }

  try {
    const results = await runScraperSearch(keyword, address, (progress) => {
      // Progress callback - could be used for SSE in future
      console.log('Scraper progress:', progress);
    });

    res.json({
      success: true,
      method: 'scraper',
      keyword,
      address,
      totalAds: results.length,
      results
    });
  } catch (error) {
    res.status(500).json({ error: error.message, method: 'scraper' });
  }
});

// POST /api/ads/search-serper - Force Serper API search
router.post('/search-serper', async (req, res) => {
  const { keyword, address } = req.body;

  if (!keyword) {
    return res.status(400).json({ error: 'Keyword is required' });
  }

  if (!address) {
    return res.status(400).json({ error: 'Address is required' });
  }

  try {
    const results = await runSerperSearch(keyword, address, (progress) => {
      console.log('Serper progress:', progress);
    });

    res.json({
      success: true,
      method: 'serper',
      keyword,
      address,
      totalAds: results.length,
      results
    });
  } catch (error) {
    res.status(500).json({ error: error.message, method: 'serper' });
  }
});

// POST /api/ads/cleanup - Clean up browser resources
router.post('/cleanup', async (req, res) => {
  try {
    await cleanup();
    res.json({ success: true, message: 'Browser resources cleaned up' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/ads/import - Import ads from Chrome extension
router.post('/import', async (req, res) => {
  const { ads, source } = req.body;

  if (!ads || !Array.isArray(ads) || ads.length === 0) {
    return res.status(400).json({ error: 'No ads provided' });
  }

  console.log(`Importing ${ads.length} ads from ${source || 'unknown source'}`);

  try {
    // Transform extension ads to match our format
    const transformedAds = ads.map((ad, index) => ({
      keyword: ad.searchQuery || '',
      location: ad.location || '',
      position: ad.position || index + 1,
      company: extractCompanyFromHeadline(ad.headline),
      headline: ad.headline || '',
      description: ad.description || '',
      displayUrl: ad.displayUrl || '',
      landingUrl: ad.landingUrl || '',
      sitelinks: ad.sitelinks || [],
      phone: ad.phone || '',
      adType: 'ppc_ad',
      source: source || 'chrome_extension',
      capturedAt: ad.capturedAt || new Date().toISOString()
    }));

    // Import to Excel
    const { appendToExcel } = require('../services/excel');
    await appendToExcel(transformedAds);

    res.json({
      success: true,
      imported: transformedAds.length,
      message: `Imported ${transformedAds.length} ads to Excel`
    });
  } catch (error) {
    console.error('Import error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Helper to extract company name from headline
function extractCompanyFromHeadline(headline) {
  if (!headline) return '';
  return headline.split('|')[0].split('-')[0].split('–')[0].trim();
}

module.exports = router;
