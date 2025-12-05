// src/services/geocode.js
// Free geocoding using OpenStreetMap Nominatim API
const axios = require('axios');

// Clean up Mapbox-style addresses for OpenStreetMap
function simplifyAddress(address) {
  // Remove "United States" from end
  let cleaned = address.replace(/, United States$/i, '').trim();

  // Split into parts
  const parts = cleaned.split(',').map(p => p.trim());

  // If it looks like "Place Name, City, State ZIP" - extract "City, State"
  if (parts.length >= 3) {
    const city = parts[parts.length - 2]; // Second to last is usually city
    let state = parts[parts.length - 1]; // Last is usually state + zip
    state = state.replace(/\d{5}(-\d{4})?/, '').trim(); // Remove ZIP
    return `${city}, ${state}`;
  } else if (parts.length === 2) {
    // Already "City, State" format
    let state = parts[1].replace(/\d{5}(-\d{4})?/, '').trim();
    return `${parts[0]}, ${state}`;
  }

  return cleaned;
}

async function geocodeAddress(address) {
  // Simplify address for better OpenStreetMap results
  const simplifiedAddress = simplifyAddress(address);
  console.log(`Geocoding: "${address}" -> simplified to: "${simplifiedAddress}"`);

  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: simplifiedAddress,
        format: 'json',
        limit: 1,
        countrycodes: 'us'
      },
      headers: {
        'User-Agent': 'CompetitorIntelTool/1.0'
      },
      timeout: 10000
    });

    if (response.data && response.data.length > 0) {
      const result = response.data[0];
      return {
        lat: parseFloat(result.lat),
        lng: parseFloat(result.lon),
        displayName: result.display_name
      };
    }

    throw new Error('Address not found');
  } catch (error) {
    console.error('Geocoding error:', error.message);
    throw error;
  }
}

// Generate search locations within a radius
// Returns array of location strings for SerpAPI
function generateSearchLocations(lat, lng, radiusMiles) {
  // For simplicity, we'll generate a location string that SerpAPI can use
  // SerpAPI accepts location as a string like "Boston, Massachusetts, United States"
  // or coordinates in UULE format

  // For now, return a single location based on the center point
  // SerpAPI will search from that location
  return [{
    name: 'Search Location',
    location: `@${lat},${lng},${radiusMiles}mi`
  }];
}

// Convert lat/lng to a location string SerpAPI understands
function formatLocationForSerpApi(lat, lng) {
  // SerpAPI can accept location as city name or as coordinates
  // Using the location parameter with a descriptive location works best
  return `${lat},${lng}`;
}

module.exports = { geocodeAddress, generateSearchLocations, formatLocationForSerpApi };
