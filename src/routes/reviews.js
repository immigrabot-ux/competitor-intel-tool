// src/routes/reviews.js
// API routes for Review Manager
const express = require('express');
const router = express.Router();
const googleService = require('../services/google');
const aiService = require('../services/ai');
const reviewScraper = require('../services/reviewScraper');
const fs = require('fs');
const path = require('path');

// In-memory cache for categorized reviews
let reviewsCache = {
  reviews: [],
  lastUpdated: null,
  locationName: null
};

// Reviews data file path
const REVIEWS_DATA_PATH = path.join(process.cwd(), 'data', 'reviews.json');

// Parse relative date strings like "a month ago", "2 weeks ago" to estimated Date
function parseRelativeDate(dateStr) {
  if (!dateStr) return new Date(0);

  const now = new Date();
  const str = dateStr.toLowerCase().replace('edited ', '');

  // Try parsing as ISO date first
  const isoDate = new Date(dateStr);
  if (!isNaN(isoDate.getTime()) && dateStr.includes('-')) {
    return isoDate;
  }

  // Parse relative dates
  const patterns = [
    { regex: /(\d+)\s*year/i, unit: 'year' },
    { regex: /a\s*year/i, unit: 'year', value: 1 },
    { regex: /(\d+)\s*month/i, unit: 'month' },
    { regex: /a\s*month/i, unit: 'month', value: 1 },
    { regex: /(\d+)\s*week/i, unit: 'week' },
    { regex: /a\s*week/i, unit: 'week', value: 1 },
    { regex: /(\d+)\s*day/i, unit: 'day' },
    { regex: /a\s*day/i, unit: 'day', value: 1 },
    { regex: /yesterday/i, unit: 'day', value: 1 },
    { regex: /today/i, unit: 'day', value: 0 },
  ];

  for (const pattern of patterns) {
    const match = str.match(pattern.regex);
    if (match) {
      const value = pattern.value !== undefined ? pattern.value : parseInt(match[1]);
      const result = new Date(now);

      switch (pattern.unit) {
        case 'year':
          result.setFullYear(result.getFullYear() - value);
          break;
        case 'month':
          result.setMonth(result.getMonth() - value);
          break;
        case 'week':
          result.setDate(result.getDate() - (value * 7));
          break;
        case 'day':
          result.setDate(result.getDate() - value);
          break;
      }
      return result;
    }
  }

  // Default to very old date if can't parse
  return new Date(0);
}

// Load reviews from file
function loadReviewsFromFile() {
  try {
    if (fs.existsSync(REVIEWS_DATA_PATH)) {
      const data = fs.readFileSync(REVIEWS_DATA_PATH, 'utf8');
      reviewsCache = JSON.parse(data);
      return reviewsCache;
    }
  } catch (error) {
    console.error('Error loading reviews:', error.message);
  }
  return reviewsCache;
}

// Save reviews to file
function saveReviewsToFile() {
  try {
    const dataDir = path.dirname(REVIEWS_DATA_PATH);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(REVIEWS_DATA_PATH, JSON.stringify(reviewsCache, null, 2));
  } catch (error) {
    console.error('Error saving reviews:', error.message);
  }
}

// GET /api/reviews/status - Check connection status
router.get('/status', (req, res) => {
  // Load from file if cache is empty
  if (reviewsCache.reviews.length === 0) {
    loadReviewsFromFile();
  }

  const connected = googleService.isConnected();
  const useMock = process.env.USE_MOCK_REVIEWS === 'true';
  const hasReviews = reviewsCache.reviews.length > 0;

  res.json({
    connected: connected || useMock || hasReviews,
    useMock,
    hasReviews,
    lastUpdated: reviewsCache.lastUpdated,
    reviewCount: reviewsCache.reviews.length,
    locationName: reviewsCache.locationName
  });
});

// GET /api/reviews/debug - Debug Google API responses
router.get('/debug', async (req, res) => {
  const debug = {
    connected: googleService.isConnected(),
    useMock: process.env.USE_MOCK_REVIEWS === 'true',
    accounts: null,
    locations: null,
    reviews: null,
    errors: []
  };

  if (!googleService.isConnected()) {
    debug.errors.push('Not connected to Google. Please authenticate first.');
    return res.json(debug);
  }

  try {
    // Get accounts
    console.log('=== DEBUG: Fetching accounts ===');
    const accounts = await googleService.getAccounts();
    debug.accounts = accounts;
    console.log('Found accounts:', accounts.length);

    if (accounts.length > 0) {
      // Get locations for first account
      const accountName = accounts[0].name;
      console.log('=== DEBUG: Fetching locations for', accountName, '===');

      try {
        const locations = await googleService.getLocations(accountName);
        debug.locations = locations;
        console.log('Found locations:', locations.length);

        if (locations.length > 0) {
          // Get reviews for first location
          const locationName = locations[0].name;
          console.log('=== DEBUG: Fetching reviews for', locationName, '===');

          try {
            const reviews = await googleService.getReviews(locationName);
            debug.reviews = reviews;
            console.log('Found reviews:', reviews.length);
          } catch (reviewError) {
            debug.errors.push('Reviews error: ' + reviewError.message);
          }
        }
      } catch (locationError) {
        debug.errors.push('Locations error: ' + locationError.message);
      }
    }
  } catch (accountError) {
    debug.errors.push('Accounts error: ' + accountError.message);
  }

  res.json(debug);
});

// GET /api/reviews/auth-url - Get Google OAuth URL
router.get('/auth-url', (req, res) => {
  try {
    const url = googleService.getAuthUrl();
    res.json({ url });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/reviews/callback - OAuth callback handler
router.get('/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) {
    return res.redirect('/?error=' + encodeURIComponent(error));
  }

  if (!code) {
    return res.redirect('/?error=No authorization code received');
  }

  try {
    await googleService.getTokenFromCode(code);
    res.redirect('/?connected=true#reviews');
  } catch (err) {
    console.error('OAuth callback error:', err.message);
    res.redirect('/?error=' + encodeURIComponent(err.message));
  }
});

// POST /api/reviews/disconnect - Disconnect Google account
router.post('/disconnect', (req, res) => {
  googleService.disconnect();
  reviewsCache = { reviews: [], lastUpdated: null, locationName: null };
  saveReviewsToFile();
  res.json({ success: true });
});

// GET /api/reviews/accounts - Get connected Google Business accounts
router.get('/accounts', async (req, res) => {
  try {
    const accounts = await googleService.getAccounts();
    res.json({ accounts });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/reviews/locations/:accountId - Get locations for an account
router.get('/locations/:accountId', async (req, res) => {
  try {
    const locations = await googleService.getLocations(req.params.accountId);
    res.json({ locations });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/reviews/sync - Sync reviews from Google (or mock)
router.post('/sync', async (req, res) => {
  const { locationName } = req.body;

  try {
    let reviews;

    // Use mock reviews if enabled or if locationName is 'mock'
    if (process.env.USE_MOCK_REVIEWS === 'true' || locationName === 'mock') {
      reviews = googleService.getMockReviews();
    } else if (!locationName) {
      return res.status(400).json({ error: 'locationName is required' });
    } else {
      reviews = await googleService.getReviews(locationName);
    }

    // Categorize reviews with AI
    console.log(`Categorizing ${reviews.length} reviews...`);
    const categorizedReviews = await aiService.categorizeReviews(reviews);

    // Update cache
    reviewsCache = {
      reviews: categorizedReviews,
      lastUpdated: new Date().toISOString(),
      locationName: locationName || 'mock'
    };

    // Save to file
    saveReviewsToFile();

    // Analyze trends
    const trends = await aiService.analyzeReviewTrends(categorizedReviews);

    res.json({
      success: true,
      reviewCount: categorizedReviews.length,
      trends,
      reviews: categorizedReviews
    });
  } catch (error) {
    console.error('Sync error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/reviews/scrape-maps - Scrape reviews from Google Maps URL
router.post('/scrape-maps', async (req, res) => {
  const { googleMapsUrl, maxReviews = 500 } = req.body;

  if (!googleMapsUrl) {
    return res.status(400).json({ error: 'googleMapsUrl is required' });
  }

  // Validate it's a Google Maps URL
  if (!googleMapsUrl.includes('google.com/maps')) {
    return res.status(400).json({ error: 'Invalid Google Maps URL. Please provide a URL like: https://www.google.com/maps/place/...' });
  }

  console.log('=== SCRAPING REVIEWS FROM GOOGLE MAPS ===');
  console.log('URL:', googleMapsUrl);

  try {
    // Scrape reviews from Google Maps
    const scrapeResult = await reviewScraper.scrapeGoogleMapsReviews(googleMapsUrl, {
      maxReviews,
      onProgress: (progress) => {
        console.log('Scrape progress:', progress);
      }
    });

    console.log(`Scraped ${scrapeResult.reviews.length} reviews from ${scrapeResult.businessName}`);

    // Categorize reviews with AI
    console.log(`Categorizing ${scrapeResult.reviews.length} reviews with AI...`);
    const categorizedReviews = await aiService.categorizeReviews(scrapeResult.reviews);

    // Update cache
    reviewsCache = {
      reviews: categorizedReviews,
      lastUpdated: new Date().toISOString(),
      locationName: scrapeResult.businessName,
      source: 'google_maps_scrape',
      sourceUrl: googleMapsUrl
    };

    // Save to file
    saveReviewsToFile();

    // Analyze trends
    const trends = await aiService.analyzeReviewTrends(categorizedReviews);

    res.json({
      success: true,
      businessName: scrapeResult.businessName,
      reviewCount: categorizedReviews.length,
      trends,
      reviews: categorizedReviews,
      scrapedAt: scrapeResult.scrapedAt
    });
  } catch (error) {
    console.error('Scrape error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/reviews - Get all cached reviews
router.get('/', (req, res) => {
  // Load from file if cache is empty
  if (reviewsCache.reviews.length === 0) {
    loadReviewsFromFile();
  }

  const { filter, topic, sort } = req.query;

  let reviews = [...reviewsCache.reviews];

  // Apply filters
  if (filter === 'gold') {
    reviews = reviews.filter(r => r.categorization?.quotable === true);
  } else if (filter === 'attention') {
    reviews = reviews.filter(r => r.categorization?.needs_attention === true);
  } else if (filter === 'positive') {
    reviews = reviews.filter(r => r.categorization?.sentiment === 'positive');
  } else if (filter === 'negative') {
    reviews = reviews.filter(r => r.categorization?.sentiment === 'negative');
  } else if (filter === 'social') {
    // Social Media Ready filter - sorted by story score
    reviews = reviews.filter(r => r.categorization?.socialMediaWorthy === true);
  }

  // Filter by topic
  if (topic) {
    reviews = reviews.filter(r =>
      r.categorization?.topics?.includes(topic)
    );
  }

  // Sort
  if (sort === 'oldest') {
    reviews.sort((a, b) => parseRelativeDate(a.createTime) - parseRelativeDate(b.createTime));
  } else if (sort === 'rating-high') {
    reviews.sort((a, b) => aiService.starRatingToNumber(b.starRating) - aiService.starRatingToNumber(a.starRating));
  } else if (sort === 'rating-low') {
    reviews.sort((a, b) => aiService.starRatingToNumber(a.starRating) - aiService.starRatingToNumber(b.starRating));
  } else if (sort === 'story-score') {
    // Sort by story score (best stories first)
    reviews.sort((a, b) => (b.categorization?.storyScore || 0) - (a.categorization?.storyScore || 0));
  } else if (filter === 'social') {
    // Default for social media filter: sort by story score
    reviews.sort((a, b) => (b.categorization?.storyScore || 0) - (a.categorization?.storyScore || 0));
  } else {
    // Default: newest first
    reviews.sort((a, b) => parseRelativeDate(b.createTime) - parseRelativeDate(a.createTime));
  }

  res.json({
    reviews,
    total: reviewsCache.reviews.length,
    filtered: reviews.length,
    lastUpdated: reviewsCache.lastUpdated
  });
});

// GET /api/reviews/stats - Get review statistics
router.get('/stats', async (req, res) => {
  if (reviewsCache.reviews.length === 0) {
    loadReviewsFromFile();
  }

  const trends = await aiService.analyzeReviewTrends(reviewsCache.reviews);

  // Count by filter type
  const goldCount = reviewsCache.reviews.filter(r => r.categorization?.quotable).length;
  const attentionCount = reviewsCache.reviews.filter(r => r.categorization?.needs_attention).length;
  const socialMediaCount = reviewsCache.reviews.filter(r => r.categorization?.socialMediaWorthy).length;

  // Get all unique topics
  const allTopics = new Set();
  reviewsCache.reviews.forEach(r => {
    (r.categorization?.topics || []).forEach(t => allTopics.add(t));
  });

  res.json({
    totalReviews: reviewsCache.reviews.length,
    goldCount,
    attentionCount,
    socialMediaCount,
    topics: Array.from(allTopics),
    trends,
    lastUpdated: reviewsCache.lastUpdated
  });
});

// POST /api/reviews/:reviewId/categorize - Re-categorize a specific review
router.post('/:reviewId/categorize', async (req, res) => {
  const { reviewId } = req.params;

  const review = reviewsCache.reviews.find(r => r.reviewId === reviewId);
  if (!review) {
    return res.status(404).json({ error: 'Review not found' });
  }

  try {
    const categorization = await aiService.categorizeReview(review.comment, review.starRating);
    review.categorization = categorization;
    saveReviewsToFile();

    res.json({ success: true, review });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/reviews/:reviewId/suggest-response - Get AI-suggested response
router.post('/:reviewId/suggest-response', async (req, res) => {
  const { reviewId } = req.params;
  const { businessName } = req.body;

  const review = reviewsCache.reviews.find(r => r.reviewId === reviewId);
  if (!review) {
    return res.status(404).json({ error: 'Review not found' });
  }

  try {
    const suggestion = await aiService.generateResponseSuggestion(review.comment, businessName);
    res.json({ suggestion });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/reviews/:reviewId/reply - Reply to a review
router.post('/:reviewId/reply', async (req, res) => {
  const { reviewId } = req.params;
  const { comment } = req.body;

  if (!comment) {
    return res.status(400).json({ error: 'Comment is required' });
  }

  const review = reviewsCache.reviews.find(r => r.reviewId === reviewId);
  if (!review) {
    return res.status(404).json({ error: 'Review not found' });
  }

  try {
    await googleService.replyToReview(review.name, comment);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
