// State
let isSearching = false;
let results = [];
let selectedAddress = null;
let geocoder = null;

// DOM Elements
const keywordsInput = document.getElementById('keywords-input');
const addressInput = document.getElementById('address-input');
const searchBtn = document.getElementById('search-btn');
const statusSection = document.getElementById('status-section');
const progressText = statusSection.querySelector('.progress-text');
const currentKeyword = statusSection.querySelector('.current-keyword');
const progressFill = statusSection.querySelector('.progress-fill');
const detectedLocationDiv = statusSection.querySelector('.detected-location');
const locationValue = statusSection.querySelector('.location-value');
const resultsContainer = document.getElementById('results-container');
const summarySection = document.getElementById('summary-section');
const summaryText = summarySection.querySelector('.summary-text');
const addressSearchSection = document.getElementById('address-search');
const statesSearchSection = document.getElementById('states-search');
const geocoderContainer = document.getElementById('geocoder-container');
const useLiveLocationCheckbox = document.getElementById('use-live-location');

// Initialize Mapbox Geocoder
async function initGeocoder() {
  try {
    const response = await fetch('/api/config');
    const config = await response.json();

    if (config.mapboxToken && typeof MapboxGeocoder !== 'undefined') {
      mapboxgl.accessToken = config.mapboxToken;

      geocoder = new MapboxGeocoder({
        accessToken: config.mapboxToken,
        types: 'address,place,locality,neighborhood,postcode',
        countries: 'us',
        placeholder: 'Enter address (e.g., 123 Main St, Providence, RI)',
        limit: 5
      });

      geocoder.addTo('#geocoder-container');

      // Handle selection
      geocoder.on('result', (e) => {
        selectedAddress = {
          name: e.result.place_name
        };
        addressInput.value = selectedAddress.name;
        console.log('Selected address:', selectedAddress);
      });

      // Handle clear
      geocoder.on('clear', () => {
        selectedAddress = null;
        addressInput.value = '';
      });

      console.log('Mapbox Geocoder initialized');
    } else {
      // Fallback to plain input if Mapbox not available
      console.log('Mapbox not available, using plain input');
      createFallbackInput();
    }
  } catch (error) {
    console.error('Error initializing geocoder:', error);
    createFallbackInput();
  }
}

// Fallback input if Mapbox fails
function createFallbackInput() {
  geocoderContainer.innerHTML = `
    <input
      type="text"
      id="address-input-fallback"
      placeholder="Enter address (e.g., 123 Main St, Providence, RI)"
      class="address-input"
    >
  `;
  const fallbackInput = document.getElementById('address-input-fallback');
  fallbackInput.addEventListener('input', (e) => {
    addressInput.value = e.target.value;
    selectedAddress = { name: e.target.value, lat: null, lng: null };
  });
  fallbackInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      searchBtn.click();
    }
  });
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  initGeocoder();
  updateAddressSectionVisibility();
});

// Tab switching
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));

    tab.classList.add('active');
    document.getElementById(`${tab.dataset.view}-view`).classList.add('active');
  });
});

// Live location toggle - show/hide address section
function updateAddressSectionVisibility() {
  const useLiveLocation = useLiveLocationCheckbox.checked;
  if (useLiveLocation) {
    addressSearchSection.classList.add('hidden');
  } else {
    addressSearchSection.classList.remove('hidden');
  }
}

useLiveLocationCheckbox.addEventListener('change', updateAddressSectionVisibility);

// Search handler
searchBtn.addEventListener('click', async () => {
  const keywordsText = keywordsInput.value.trim();
  const keywords = keywordsText.split('\n').map(k => k.trim()).filter(k => k);
  const useLiveLocation = useLiveLocationCheckbox.checked;
  const address = addressInput.value || (selectedAddress ? selectedAddress.name : '');

  if (keywords.length === 0) {
    alert('Please enter at least one keyword');
    return;
  }

  if (!useLiveLocation && !address) {
    alert('Please enter an address or enable "Use my live location"');
    return;
  }

  await runBatchSearch(keywords, useLiveLocation, address);
});

// Enter key handler for keywords (Ctrl+Enter to search)
keywordsInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter' && e.ctrlKey) {
    searchBtn.click();
  }
});

// Batch search function
async function runBatchSearch(keywords, useLiveLocation, address) {
  isSearching = true;
  results = [];

  // Update UI
  searchBtn.disabled = true;
  searchBtn.textContent = 'Searching...';
  statusSection.classList.remove('hidden');
  statusSection.style.background = '#f0f9ff';
  statusSection.style.borderColor = '#bae6fd';
  progressText.style.color = '#0369a1';
  progressText.textContent = `Searching ${keywords.length} keyword${keywords.length > 1 ? 's' : ''}...`;
  currentKeyword.textContent = '';
  progressFill.style.width = '0%';
  detectedLocationDiv.classList.add('hidden');
  summarySection.classList.add('hidden');
  resultsContainer.innerHTML = '';

  try {
    const response = await fetch('/api/ads/search-batch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        keywords,
        useLiveLocation,
        address: useLiveLocation ? null : address
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Search failed');
    }

    results = data.results;

    // Render results
    renderResults(results);

    // Show detected location if available
    if (data.detectedLocation) {
      detectedLocationDiv.classList.remove('hidden');
      locationValue.textContent = data.detectedLocation;
    }

    // Show summary
    summarySection.classList.remove('hidden');
    let summaryParts = [
      `${data.totalKeywords} keyword${data.totalKeywords > 1 ? 's' : ''} searched`,
      `${data.totalAdsFound} ad${data.totalAdsFound !== 1 ? 's' : ''} found`
    ];

    if (data.detectedLocation) {
      summaryParts.push(`Location: ${data.detectedLocation}`);
    }

    if (data.errors && data.errors.length > 0) {
      summaryParts.push(`${data.errors.length} error${data.errors.length > 1 ? 's' : ''}`);
    }

    summaryText.textContent = summaryParts.join(' | ');

    // Update progress to complete
    progressFill.style.width = '100%';
    progressText.textContent = 'Search complete!';
    progressText.style.color = '#059669';
    statusSection.style.background = '#ecfdf5';
    statusSection.style.borderColor = '#6ee7b7';

  } catch (error) {
    progressText.textContent = `Error: ${error.message}`;
    statusSection.style.background = '#fef2f2';
    statusSection.style.borderColor = '#fecaca';
    progressText.style.color = '#dc2626';
  } finally {
    isSearching = false;
    searchBtn.disabled = false;
    searchBtn.textContent = 'Search All';
  }
}

// Render results
function renderResults(results) {
  if (results.length === 0) {
    resultsContainer.innerHTML = '<p class="empty-state">No ads found for these keywords.</p>';
    return;
  }

  resultsContainer.innerHTML = results.map(result => `
    <div class="result-card">
      <div class="result-header">
        <span class="position-badge">#${result.position}</span>
        <span class="location-badge">${escapeHtml(result.location || '')}</span>
        <span class="keyword-badge">${escapeHtml(result.keyword || '')}</span>
        ${result.adType ? `<span class="ad-type-badge">${escapeHtml(result.adType.replace('_', ' '))}</span>` : ''}
        <span class="company-name">${escapeHtml(result.company)}</span>
      </div>
      <div class="result-body">
        <div class="result-row">
          <span class="result-label">Headline</span>
          <span class="result-value">${escapeHtml(result.headline)}</span>
        </div>
        <div class="result-row">
          <span class="result-label">Description</span>
          <span class="result-value">${escapeHtml(result.description)}</span>
        </div>
        <div class="result-row">
          <span class="result-label">URL</span>
          <span class="result-value">${escapeHtml(result.displayUrl)}</span>
        </div>
        ${result.sitelinks && result.sitelinks.length > 0 ? `
          <div class="result-row">
            <span class="result-label">Sitelinks</span>
            <div class="sitelinks">
              ${result.sitelinks.map(s => `<span class="sitelink-tag">${escapeHtml(s.title)}</span>`).join('')}
            </div>
          </div>
        ` : ''}
        ${result.phone ? `
          <div class="result-row">
            <span class="result-label">Phone</span>
            <span class="result-value">${escapeHtml(result.phone)}</span>
          </div>
        ` : ''}
        <div class="result-row">
          <span class="result-label">Screenshots</span>
          <span class="screenshot-status">
            ${result.adScreenshot ? `<button class="view-screenshot-btn" onclick="viewScreenshot('${result.adScreenshot}')">Ad</button>` : ''}
            ${result.landingScreenshot ? `<button class="view-screenshot-btn" onclick="viewScreenshot('${result.landingScreenshot}')">Landing</button>` : ''}
            ${!result.adScreenshot && !result.landingScreenshot ? '<span class="error">None</span>' : ''}
          </span>
        </div>
      </div>
    </div>
  `).join('');
}

// View screenshot
function viewScreenshot(filename) {
  window.open(`/api/screenshots/${filename}`, '_blank');
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ===========================================
// REVIEWS MODULE
// ===========================================

// Reviews State
let reviewsData = [];
let reviewsConnected = false;
let currentFilter = 'all';
let currentSort = 'newest';
let currentTopic = null;

// Reviews DOM Elements
const reviewsConnectSection = document.getElementById('reviews-connect-section');
const reviewsMainSection = document.getElementById('reviews-main-section');
const googleMapsUrlInput = document.getElementById('google-maps-url');
const scrapeReviewsBtn = document.getElementById('scrape-reviews-btn');
const useMockReviewsBtn = document.getElementById('use-mock-reviews-btn');
const scrapeNewBtn = document.getElementById('scrape-new-btn');
const clearReviewsBtn = document.getElementById('clear-reviews-btn');
const reviewsContainer = document.getElementById('reviews-container');
const reviewFilter = document.getElementById('review-filter');
const reviewSort = document.getElementById('review-sort');
const reviewsStats = document.getElementById('reviews-stats');
const syncProgress = document.getElementById('sync-progress');
const topicFilters = document.getElementById('topic-filters');

// Check reviews connection status on load
async function checkReviewsStatus() {
  try {
    const response = await fetch('/api/reviews/status');
    const status = await response.json();

    reviewsConnected = status.connected || status.hasReviews;

    if (reviewsConnected || status.hasReviews) {
      showReviewsMain();
      if (status.hasReviews) {
        loadReviews();
      }
    } else {
      showReviewsConnect();
    }
  } catch (error) {
    console.error('Error checking reviews status:', error);
    showReviewsConnect();
  }
}

// Show connection screen
function showReviewsConnect() {
  reviewsConnectSection.classList.remove('hidden');
  reviewsMainSection.classList.add('hidden');
}

// Show main reviews screen
function showReviewsMain() {
  reviewsConnectSection.classList.add('hidden');
  reviewsMainSection.classList.remove('hidden');
}

// Scrape reviews from Google Maps URL
scrapeReviewsBtn?.addEventListener('click', async () => {
  const googleMapsUrl = googleMapsUrlInput?.value?.trim();

  if (!googleMapsUrl) {
    alert('Please enter a Google Maps URL');
    return;
  }

  if (!googleMapsUrl.includes('google.com/maps')) {
    alert('Please enter a valid Google Maps URL (e.g., https://www.google.com/maps/place/...)');
    return;
  }

  await scrapeGoogleMapsReviews(googleMapsUrl);
});

// Use mock/demo reviews
useMockReviewsBtn?.addEventListener('click', async () => {
  useMockReviewsBtn.disabled = true;
  useMockReviewsBtn.textContent = 'Loading...';

  try {
    await syncReviews('mock');
    showReviewsMain();
  } catch (error) {
    console.error('Error loading mock reviews:', error);
    alert('Failed to load demo reviews: ' + error.message);
  } finally {
    useMockReviewsBtn.disabled = false;
    useMockReviewsBtn.textContent = 'Use Demo Reviews';
  }
});

// Scrape new business - go back to connect screen
scrapeNewBtn?.addEventListener('click', () => {
  showReviewsConnect();
  if (googleMapsUrlInput) {
    googleMapsUrlInput.value = '';
  }
});

// Clear all reviews
clearReviewsBtn?.addEventListener('click', async () => {
  if (!confirm('Are you sure you want to clear all reviews?')) {
    return;
  }

  try {
    await fetch('/api/reviews/disconnect', { method: 'POST' });
    reviewsData = [];
    reviewsConnected = false;
    showReviewsConnect();
  } catch (error) {
    console.error('Error clearing reviews:', error);
    alert('Failed to clear reviews: ' + error.message);
  }
});

// Sync reviews from API
async function syncReviews(locationName) {
  syncProgress.classList.remove('hidden');
  syncReviewsBtn.disabled = true;

  const progressMessage = syncProgress.querySelector('.progress-message');
  const progressFill = syncProgress.querySelector('.progress-fill');

  progressMessage.textContent = 'Fetching reviews...';
  progressFill.style.width = '20%';

  try {
    const response = await fetch('/api/reviews/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locationName })
    });

    progressMessage.textContent = 'Categorizing with AI...';
    progressFill.style.width = '60%';

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Sync failed');
    }

    progressMessage.textContent = 'Done!';
    progressFill.style.width = '100%';

    reviewsData = data.reviews || [];
    updateReviewsUI();

    setTimeout(() => {
      syncProgress.classList.add('hidden');
      progressFill.style.width = '0%';
    }, 1000);

  } catch (error) {
    progressMessage.textContent = 'Error: ' + error.message;
    progressFill.style.background = '#dc2626';

    setTimeout(() => {
      syncProgress.classList.add('hidden');
      progressFill.style.width = '0%';
      progressFill.style.background = '';
    }, 3000);

    throw error;
  } finally {
    // syncReviewsBtn is no longer used but keep for compatibility
  }
}

// Scrape reviews from Google Maps
async function scrapeGoogleMapsReviews(googleMapsUrl) {
  // Show progress and switch to main view
  showReviewsMain();
  syncProgress.classList.remove('hidden');
  scrapeReviewsBtn.disabled = true;
  scrapeReviewsBtn.textContent = 'Scraping...';

  const progressMessage = syncProgress.querySelector('.progress-message');
  const progressFill = syncProgress.querySelector('.progress-fill');

  progressMessage.textContent = 'Connecting to Chrome browser...';
  progressFill.style.width = '10%';

  try {
    progressMessage.textContent = 'Scraping reviews from Google Maps...';
    progressFill.style.width = '30%';

    const response = await fetch('/api/reviews/scrape-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ googleMapsUrl, maxReviews: 500 })
    });

    progressMessage.textContent = 'Processing and categorizing reviews...';
    progressFill.style.width = '70%';

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Scraping failed');
    }

    progressMessage.textContent = `Done! Found ${data.reviewCount} reviews from ${data.businessName}`;
    progressFill.style.width = '100%';
    progressFill.style.background = '#22c55e';

    reviewsData = data.reviews || [];
    reviewsConnected = true;
    updateReviewsUI();
    fetchReviewStats();

    setTimeout(() => {
      syncProgress.classList.add('hidden');
      progressFill.style.width = '0%';
      progressFill.style.background = '';
    }, 2000);

  } catch (error) {
    console.error('Scrape error:', error);
    progressMessage.textContent = 'Error: ' + error.message;
    progressFill.style.background = '#dc2626';

    setTimeout(() => {
      syncProgress.classList.add('hidden');
      progressFill.style.width = '0%';
      progressFill.style.background = '';
      // Go back to connect screen on error
      showReviewsConnect();
    }, 3000);
  } finally {
    scrapeReviewsBtn.disabled = false;
    scrapeReviewsBtn.textContent = 'Import Reviews';
  }
}

// Load cached reviews
async function loadReviews() {
  try {
    const params = new URLSearchParams();
    if (currentFilter !== 'all') params.append('filter', currentFilter);
    if (currentSort !== 'newest') params.append('sort', currentSort);
    if (currentTopic) params.append('topic', currentTopic);

    const response = await fetch('/api/reviews?' + params.toString());
    const data = await response.json();

    reviewsData = data.reviews || [];
    updateReviewsUI();

    // Also fetch stats
    fetchReviewStats();
  } catch (error) {
    console.error('Error loading reviews:', error);
  }
}

// Fetch review statistics
async function fetchReviewStats() {
  try {
    const response = await fetch('/api/reviews/stats');
    const stats = await response.json();

    if (stats.totalReviews > 0) {
      reviewsStats.classList.remove('hidden');

      document.getElementById('total-reviews-count').textContent = stats.totalReviews;
      document.getElementById('social-count').textContent = stats.socialMediaCount || 0;
      document.getElementById('gold-count').textContent = stats.goldCount;
      document.getElementById('attention-count').textContent = stats.attentionCount;
      document.getElementById('positive-percent').textContent =
        (stats.trends?.sentimentBreakdown?.positivePercent || 0) + '%';

      // Update sidebar counts
      document.getElementById('sidebar-social-count').textContent = stats.socialMediaCount || 0;
      document.getElementById('sidebar-gold-count').textContent = stats.goldCount;
      document.getElementById('sidebar-attention-count').textContent = stats.attentionCount;
      document.getElementById('sidebar-all-count').textContent = stats.totalReviews;

      // Update topic filters
      updateTopicFilters(stats.topics || []);
    }
  } catch (error) {
    console.error('Error fetching stats:', error);
  }
}

// Update topic filters in sidebar
function updateTopicFilters(topics) {
  topicFilters.innerHTML = topics.map(topic => `
    <div class="sidebar-item topic-item ${currentTopic === topic ? 'active' : ''}" data-topic="${topic}">
      ${formatTopic(topic)}
    </div>
  `).join('');

  // Add click handlers
  topicFilters.querySelectorAll('.topic-item').forEach(item => {
    item.addEventListener('click', () => {
      const topic = item.dataset.topic;
      currentTopic = currentTopic === topic ? null : topic;

      // Update active state
      topicFilters.querySelectorAll('.topic-item').forEach(i => i.classList.remove('active'));
      if (currentTopic) item.classList.add('active');

      loadReviews();
    });
  });
}

// Format topic name for display
function formatTopic(topic) {
  return topic.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// Update reviews UI
function updateReviewsUI() {
  if (reviewsData.length === 0) {
    reviewsContainer.innerHTML = '<p class="empty-state">No reviews found. Click "Sync Reviews" to load reviews.</p>';
    return;
  }

  reviewsContainer.innerHTML = reviewsData.map(review => renderReviewCard(review)).join('');

  // Add event listeners to buttons
  reviewsContainer.querySelectorAll('.copy-quote-btn').forEach(btn => {
    btn.addEventListener('click', () => copyQuote(btn.dataset.quote));
  });

  reviewsContainer.querySelectorAll('.copy-social-btn').forEach(btn => {
    btn.addEventListener('click', () => copyForSocial(btn.dataset.snippet, btn.dataset.headline, btn.dataset.reviewer));
  });

  reviewsContainer.querySelectorAll('.suggest-response-btn').forEach(btn => {
    btn.addEventListener('click', () => suggestResponse(btn.dataset.reviewId));
  });
}

// Render a single review card
function renderReviewCard(review) {
  const cat = review.categorization || {};
  const stars = getStarRating(review.starRating);
  // Use the relative date string directly (e.g., "a month ago")
  // since Google Maps provides relative dates, not ISO dates
  const date = review.createTime || 'Unknown date';
  const isGold = cat.quotable;
  const needsAttention = cat.needs_attention;
  const isSocialWorthy = cat.socialMediaWorthy;

  // Platform icon mapping
  const platformIcons = {
    'instagram': 'IG',
    'facebook': 'FB',
    'google_ads': 'Ads'
  };

  return `
    <div class="review-card ${isGold ? 'gold-review' : ''} ${needsAttention ? 'attention-review' : ''} ${isSocialWorthy ? 'social-review' : ''}">
      <div class="review-header">
        <div class="review-stars">${stars}</div>
        ${isSocialWorthy ? '<span class="social-badge">Social Media Ready</span>' : ''}
        ${isGold && !isSocialWorthy ? '<span class="gold-badge">Marketing Gold</span>' : ''}
        ${needsAttention ? '<span class="attention-badge">Needs Attention</span>' : ''}
      </div>

      ${isSocialWorthy && cat.suggestedHeadline ? `
        <div class="social-headline">
          <span class="headline-icon">💡</span>
          <span class="headline-text">${escapeHtml(cat.suggestedHeadline)}</span>
          ${cat.suggestedPlatform ? `<span class="platform-tag">${platformIcons[cat.suggestedPlatform] || cat.suggestedPlatform}</span>` : ''}
        </div>
      ` : ''}

      ${isSocialWorthy && cat.quotableSnippet ? `
        <div class="social-snippet">
          <span class="quote-icon">"</span>
          <span class="quote-text">${escapeHtml(cat.quotableSnippet)}</span>
        </div>
      ` : ''}

      <div class="review-text">${escapeHtml(review.comment || 'No comment')}</div>

      ${!isSocialWorthy && cat.quote_snippet ? `
        <div class="quote-snippet">
          <span class="quote-icon">"</span>
          <span class="quote-text">${escapeHtml(cat.quote_snippet)}</span>
        </div>
      ` : ''}

      ${isSocialWorthy ? `
        <div class="social-scores">
          <span class="score-item" title="Story Score">📖 ${cat.storyScore || 0}/10</span>
          <span class="score-item" title="Specificity">🎯 ${cat.specificityScore || 0}/10</span>
          <span class="score-item" title="Emotional Impact">❤️ ${cat.emotionalImpact || 0}/10</span>
        </div>
      ` : ''}

      <div class="review-meta">
        <span class="reviewer-name">${escapeHtml(review.reviewer?.displayName || 'Anonymous')}</span>
        <span class="review-date">${date}</span>
      </div>

      ${cat.topics && cat.topics.length > 0 ? `
        <div class="review-topics">
          ${cat.topics.map(t => `<span class="topic-tag">${formatTopic(t)}</span>`).join('')}
        </div>
      ` : ''}

      ${cat.summary ? `<div class="review-summary">${escapeHtml(cat.summary)}</div>` : ''}

      <div class="review-actions">
        ${isSocialWorthy ? `
          <button class="copy-social-btn" data-snippet="${escapeHtml(cat.quotableSnippet || cat.quote_snippet || review.comment)}" data-headline="${escapeHtml(cat.suggestedHeadline || '')}" data-reviewer="${escapeHtml(review.reviewer?.displayName || 'A Customer')}">
            Copy for Social
          </button>
        ` : ''}
        ${isGold && cat.quote_snippet && !isSocialWorthy ? `
          <button class="copy-quote-btn" data-quote="${escapeHtml(cat.quote_snippet)}">
            Copy Quote
          </button>
        ` : ''}
        ${needsAttention ? `
          <button class="suggest-response-btn" data-review-id="${review.reviewId}">
            Suggest Response
          </button>
        ` : ''}
      </div>
    </div>
  `;
}

// Get star rating display
function getStarRating(rating) {
  const numStars = typeof rating === 'string' ?
    { 'ONE': 1, 'TWO': 2, 'THREE': 3, 'FOUR': 4, 'FIVE': 5 }[rating] || 0 :
    rating;
  return '★'.repeat(numStars) + '☆'.repeat(5 - numStars);
}

// Copy quote to clipboard
async function copyQuote(quote) {
  try {
    await navigator.clipboard.writeText(quote);
    alert('Quote copied to clipboard!');
  } catch (error) {
    // Fallback for older browsers
    const textarea = document.createElement('textarea');
    textarea.value = quote;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    alert('Quote copied to clipboard!');
  }
}

// Copy formatted text for social media
async function copyForSocial(snippet, headline, reviewer) {
  // Format for social media post
  const formattedText = `${headline ? headline + '\n\n' : ''}"${snippet}"\n\n- ${reviewer}`;

  try {
    await navigator.clipboard.writeText(formattedText);
    alert('Copied for social media!\n\nFormatted text ready to paste.');
  } catch (error) {
    // Fallback for older browsers
    const textarea = document.createElement('textarea');
    textarea.value = formattedText;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    alert('Copied for social media!\n\nFormatted text ready to paste.');
  }
}

// Suggest response for negative review
async function suggestResponse(reviewId) {
  const btn = document.querySelector(`[data-review-id="${reviewId}"]`);
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Generating...';

  try {
    const response = await fetch(`/api/reviews/${reviewId}/suggest-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessName: 'our team' })
    });

    const data = await response.json();

    if (data.suggestion) {
      // Show response in a modal or alert
      const userAction = confirm(`Suggested Response:\n\n"${data.suggestion}"\n\nCopy to clipboard?`);
      if (userAction) {
        await navigator.clipboard.writeText(data.suggestion);
        alert('Response copied to clipboard!');
      }
    }
  } catch (error) {
    console.error('Error generating response:', error);
    alert('Failed to generate response: ' + error.message);
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

// Filter change handler
reviewFilter?.addEventListener('change', (e) => {
  currentFilter = e.target.value;
  loadReviews();
});

// Sort change handler
reviewSort?.addEventListener('change', (e) => {
  currentSort = e.target.value;
  loadReviews();
});

// Sidebar filter click handlers
document.querySelectorAll('.reviews-sidebar .sidebar-item:not(.topic-item)').forEach(item => {
  item.addEventListener('click', () => {
    const filter = item.dataset.filter;
    if (!filter) return;

    // Update active state
    document.querySelectorAll('.reviews-sidebar .sidebar-item').forEach(i => i.classList.remove('active'));
    item.classList.add('active');

    // Update filter dropdown
    currentFilter = filter;
    currentTopic = null;
    reviewFilter.value = filter;

    loadReviews();
  });
});

// Initialize reviews on page load
document.addEventListener('DOMContentLoaded', () => {
  checkReviewsStatus();
});
