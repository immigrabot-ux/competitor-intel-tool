// src/services/serper.js
// Updated to use SerpAPI with address-based location search
const axios = require('axios');

// Legacy state-to-location mapping (kept for backwards compatibility)
// Note: The searchAdsByLocation function will look up canonical names from SerpAPI
const LOCATIONS = {
  'RI': 'Providence, Rhode Island',
  'MA': 'Boston, Massachusetts',
  'CT': 'Hartford, Connecticut',
  'NH': 'Manchester, New Hampshire',
  'NJ': 'Newark, New Jersey'
};

// Search ads by state code (legacy method)
async function searchAds(keyword, stateCode) {
  const location = LOCATIONS[stateCode];

  if (!location) {
    throw new Error(`Unknown state code: ${stateCode}`);
  }

  return searchAdsByLocation(keyword, location);
}

// Search ads by location string
// location should be a city/state like "Attleboro, Massachusetts"
// We'll look up the canonical SerpAPI location name first
async function searchAdsByLocation(keyword, location) {
  let response;
  let lastError;

  // Look up canonical location from SerpAPI
  let canonicalLocation = location;
  try {
    const cityName = location.split(',')[0].trim();
    const locResponse = await axios.get('https://serpapi.com/locations.json', {
      params: { q: cityName, limit: 5 },
      timeout: 10000
    });

    if (locResponse.data && locResponse.data.length > 0) {
      // Find the best match - prefer one that matches our state
      const statePart = location.split(',')[1]?.trim().toLowerCase() || '';
      const match = locResponse.data.find(loc =>
        loc.canonical_name.toLowerCase().includes(statePart)
      ) || locResponse.data[0];

      canonicalLocation = match.canonical_name;
      console.log(`SerpAPI canonical location: "${location}" -> "${canonicalLocation}"`);
    }
  } catch (e) {
    console.log('Could not look up canonical location, using as-is:', e.message);
  }

  const params = {
    engine: 'google',
    q: keyword,
    location: canonicalLocation,
    google_domain: 'google.com',
    gl: 'us',
    hl: 'en',
    device: 'mobile',  // Mobile returns more PPC ads than desktop
    api_key: process.env.SERPER_API_KEY
  };

  console.log(`SerpAPI params:`, { q: keyword, location: canonicalLocation, device: 'mobile' });

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      response = await axios.get('https://serpapi.com/search.json', {
        params,
        timeout: 30000
      });
      break;
    } catch (err) {
      lastError = err;
      console.log(`Attempt ${attempt} failed for ${location}: ${err.message}`);
      if (attempt < 3) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  if (!response) {
    throw lastError || new Error('Failed to fetch search results');
  }

  const data = response.data;
  let allAds = [];

  // Debug: log response keys
  console.log('SerpAPI response keys:', Object.keys(data).join(', '));
  console.log('ads array exists:', !!data.ads, 'length:', data.ads?.length || 0);

  // ONLY capture traditional PPC Search Ads from ads[] array
  // Ignore: local_ads, local_results, shopping_results (per user request)
  // Mobile ads have different field names than desktop
  if (data.ads && Array.isArray(data.ads)) {
    allAds = data.ads.map(ad => ({
      // Mobile often uses 'source' instead of 'title', or title may be in description
      title: ad.title || ad.source || extractTitleFromDescription(ad.description),
      description: ad.description || '',
      displayUrl: ad.displayed_link || ad.display_link || '',
      // Use 'link' first (actual URL), fall back to extracting from displayed_link
      // Avoid tracking_link as it's a Google redirect that often fails
      landingUrl: ad.link || extractLandingUrl(ad.displayed_link) || '',
      sitelinks: ad.sitelinks || [],
      phone: ad.phone || '',
      source: 'ppc_ad'
    }));
  }

  console.log(`Found ${allAds.length} PPC ads for "${location}"`);

  return allAds.map((ad, index) => ({
    position: index + 1,
    company: extractCompanyName(ad.title),
    headline: ad.title,
    description: ad.description || '',
    displayUrl: ad.displayUrl || '',
    landingUrl: ad.landingUrl || '',
    sitelinks: (ad.sitelinks || []).map(s => ({
      title: s.title || s,
      link: s.link || ''
    })),
    adType: 'ppc_ad'
  }));
}

function extractCompanyName(title) {
  if (!title) return '';
  return title.split('|')[0].split('-')[0].trim();
}

// Extract title from description for mobile ads that don't have a title field
function extractTitleFromDescription(description) {
  if (!description) return '';
  // Often the first part before a period or dash is the title-like content
  const firstPart = description.split('.')[0].split(' - ')[0];
  return firstPart.length > 50 ? firstPart.substring(0, 50) + '...' : firstPart;
}

// Convert displayed_link to a usable URL for screenshots
// displayed_link is like "http://www.masstechroofing.com/roofing-company" or "https://www.masterroof.com"
function extractLandingUrl(displayedLink) {
  if (!displayedLink) return '';
  // If it already starts with http, use it
  if (displayedLink.startsWith('http')) {
    // Clean up any path fragments that look like breadcrumbs (contain ›)
    return displayedLink.split(' ')[0].replace(/\s*›.*$/, '');
  }
  // Otherwise, prepend https://
  return 'https://' + displayedLink.split(' ')[0].replace(/\s*›.*$/, '');
}

// Generate keyword variations to improve ad coverage
function generateKeywordVariations(keyword) {
  const variations = [keyword];
  const lowerKeyword = keyword.toLowerCase();

  // Common patterns to expand
  if (lowerKeyword.includes('near me')) {
    const base = keyword.replace(/\s*near me\s*/i, ' ').trim();
    variations.push(base + ' contractors');
    variations.push(base + ' services');
    variations.push(base + ' companies');
  } else if (lowerKeyword.includes('company') || lowerKeyword.includes('companies')) {
    const base = keyword.replace(/\s*(company|companies)\s*/i, ' ').trim();
    variations.push(base + ' contractors');
    variations.push(base + ' near me');
  } else if (lowerKeyword.includes('contractor')) {
    const base = keyword.replace(/\s*contractors?\s*/i, ' ').trim();
    variations.push(base + ' company');
    variations.push(base + ' near me');
  } else {
    // Generic keyword - add common suffixes
    variations.push(keyword + ' contractors');
    variations.push(keyword + ' near me');
  }

  // Dedupe and limit to 3 variations
  return [...new Set(variations)].slice(0, 3);
}

// Search with multiple keyword variations and combine/dedupe results
async function searchAdsWithVariations(keyword, location) {
  const variations = generateKeywordVariations(keyword);
  console.log(`Searching with ${variations.length} keyword variations:`, variations);

  const allAds = [];
  const seenDomains = new Set();

  for (const variant of variations) {
    try {
      const ads = await searchAdsByLocation(variant, location);

      // Add unique ads (dedupe by domain)
      for (const ad of ads) {
        const domain = extractDomain(ad.displayUrl || ad.landingUrl);
        if (domain && !seenDomains.has(domain)) {
          seenDomains.add(domain);
          ad.searchKeyword = variant; // Track which keyword found this ad
          allAds.push(ad);
        }
      }
    } catch (e) {
      console.log(`Variation "${variant}" failed:`, e.message);
    }
  }

  // Re-assign positions after deduplication
  return allAds.map((ad, index) => ({
    ...ad,
    position: index + 1
  }));
}

// Extract domain from URL for deduplication
function extractDomain(url) {
  if (!url) return null;
  try {
    const cleaned = url.replace(/^https?:\/\//, '').replace(/^www\./, '');
    return cleaned.split('/')[0].toLowerCase();
  } catch (e) {
    return null;
  }
}

module.exports = { searchAds, searchAdsByLocation, searchAdsWithVariations, LOCATIONS };
