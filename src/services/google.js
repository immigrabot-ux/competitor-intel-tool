// src/services/google.js
// Google Business Profile OAuth and Reviews service
const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

// Token storage path
const TOKEN_PATH = path.join(process.cwd(), 'data', 'google-tokens.json');

// Ensure data directory exists
function ensureDataDir() {
  const dataDir = path.dirname(TOKEN_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
}

// Create OAuth2 client
function createOAuth2Client() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/reviews/callback'
  );
}

// Get authorization URL
function getAuthUrl() {
  const oauth2Client = createOAuth2Client();

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // Force consent to always get refresh token
    scope: [
      'https://www.googleapis.com/auth/business.manage'
    ]
  });
}

// Exchange authorization code for tokens
async function getTokenFromCode(code) {
  const oauth2Client = createOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);

  // Save tokens to file
  ensureDataDir();
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));

  return tokens;
}

// Load saved tokens
function loadTokens() {
  try {
    if (fs.existsSync(TOKEN_PATH)) {
      const data = fs.readFileSync(TOKEN_PATH, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading tokens:', error.message);
  }
  return null;
}

// Save tokens
function saveTokens(tokens) {
  ensureDataDir();
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
}

// Check if connected
function isConnected() {
  const tokens = loadTokens();
  return tokens && (tokens.access_token || tokens.refresh_token);
}

// Get authenticated client
async function getAuthenticatedClient() {
  const tokens = loadTokens();

  if (!tokens) {
    throw new Error('Not authenticated. Please connect your Google Business Profile first.');
  }

  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials(tokens);

  // Set up token refresh handler
  oauth2Client.on('tokens', (newTokens) => {
    console.log('Tokens refreshed');
    const updatedTokens = { ...tokens, ...newTokens };
    saveTokens(updatedTokens);
  });

  return oauth2Client;
}

// Get list of business accounts
async function getAccounts() {
  const auth = await getAuthenticatedClient();

  console.log('=== FETCHING GOOGLE BUSINESS ACCOUNTS ===');
  console.log('Trying multiple API approaches...\n');

  // Approach 1: My Business Account Management API v1
  try {
    console.log('APPROACH 1: mybusinessaccountmanagement.googleapis.com/v1/accounts');
    const mybusinessaccountmanagement = google.mybusinessaccountmanagement({ version: 'v1', auth });
    const response = await mybusinessaccountmanagement.accounts.list();
    console.log('SUCCESS! Accounts:', JSON.stringify(response.data, null, 2));
    return response.data.accounts || [];
  } catch (error) {
    console.error('APPROACH 1 FAILED:', error.message);
    console.error('Error code:', error.response?.status);
    console.error('Error details:', JSON.stringify(error.response?.data?.error || {}, null, 2));
  }

  // Approach 2: Direct REST call to v4 API
  try {
    console.log('\nAPPROACH 2: mybusiness.googleapis.com/v4/accounts (direct REST)');
    const response = await auth.request({
      url: 'https://mybusiness.googleapis.com/v4/accounts',
      method: 'GET'
    });
    console.log('SUCCESS! Accounts:', JSON.stringify(response.data, null, 2));
    return response.data.accounts || [];
  } catch (error) {
    console.error('APPROACH 2 FAILED:', error.message);
    console.error('Error code:', error.response?.status);
    console.error('Error details:', JSON.stringify(error.response?.data?.error || {}, null, 2));
  }

  // Approach 3: Business Profile Performance API (different endpoint)
  try {
    console.log('\nAPPROACH 3: businessprofileperformance.googleapis.com');
    const response = await auth.request({
      url: 'https://businessprofileperformance.googleapis.com/v1/locations',
      method: 'GET'
    });
    console.log('SUCCESS! Response:', JSON.stringify(response.data, null, 2));
    return response.data.locations || [];
  } catch (error) {
    console.error('APPROACH 3 FAILED:', error.message);
    console.error('Error code:', error.response?.status);
    console.error('Error details:', JSON.stringify(error.response?.data?.error || {}, null, 2));
  }

  throw new Error('All API approaches failed. See logs above for details.');
}

// Get locations for an account
async function getLocations(accountId) {
  const auth = await getAuthenticatedClient();
  const mybusinessbusinessinformation = google.mybusinessbusinessinformation({ version: 'v1', auth });

  try {
    console.log('=== FETCHING LOCATIONS FOR ACCOUNT:', accountId, '===');
    const response = await mybusinessbusinessinformation.accounts.locations.list({
      parent: accountId,
      readMask: 'name,title,storefrontAddress'
    });
    console.log('Locations API Response:', JSON.stringify(response.data, null, 2));
    return response.data.locations || [];
  } catch (error) {
    console.error('Error fetching locations:', error.message);
    console.error('Full error:', JSON.stringify(error.response?.data || error, null, 2));
    throw error;
  }
}

// Get reviews for a location
async function getReviews(locationName) {
  const auth = await getAuthenticatedClient();

  // Use the My Business API v4 for reviews (v1 doesn't have reviews)
  // Note: The reviews API endpoint format is: accounts/{accountId}/locations/{locationId}/reviews

  try {
    console.log('=== FETCHING REVIEWS FOR LOCATION:', locationName, '===');
    // Make direct API request since reviews API is quirky
    const response = await auth.request({
      url: `https://mybusiness.googleapis.com/v4/${locationName}/reviews`,
      method: 'GET'
    });

    console.log('Reviews API Response:', JSON.stringify(response.data, null, 2));
    return response.data.reviews || [];
  } catch (error) {
    console.error('Error fetching reviews:', error.message);
    console.error('Full error:', JSON.stringify(error.response?.data || error, null, 2));

    // If API fails, return mock data for testing
    if (process.env.USE_MOCK_REVIEWS === 'true') {
      console.log('Falling back to mock reviews');
      return getMockReviews();
    }

    throw error;
  }
}

// Reply to a review
async function replyToReview(reviewName, comment) {
  const auth = await getAuthenticatedClient();

  try {
    const response = await auth.request({
      url: `https://mybusiness.googleapis.com/v4/${reviewName}/reply`,
      method: 'PUT',
      data: { comment }
    });

    return response.data;
  } catch (error) {
    console.error('Error replying to review:', error.message);
    throw error;
  }
}

// Disconnect (remove saved tokens)
function disconnect() {
  try {
    if (fs.existsSync(TOKEN_PATH)) {
      fs.unlinkSync(TOKEN_PATH);
    }
    return true;
  } catch (error) {
    console.error('Error disconnecting:', error.message);
    return false;
  }
}

// Mock reviews for testing without Google API
function getMockReviews() {
  return [
    {
      reviewId: 'mock-1',
      reviewer: { displayName: 'John Smith', profilePhotoUrl: '' },
      starRating: 'FIVE',
      comment: 'Absolutely amazing service! The team was professional, arrived on time, and did an incredible job on our roof. They cleaned up everything afterwards. I would highly recommend them to anyone looking for quality roofing work. Best decision we ever made!',
      createTime: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      updateTime: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      name: 'accounts/123/locations/456/reviews/mock-1'
    },
    {
      reviewId: 'mock-2',
      reviewer: { displayName: 'Sarah Johnson', profilePhotoUrl: '' },
      starRating: 'FIVE',
      comment: 'From start to finish, this company exceeded our expectations. Fair pricing, excellent communication throughout the project, and the quality of work speaks for itself. Our neighbors have already asked for their contact info!',
      createTime: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      updateTime: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      name: 'accounts/123/locations/456/reviews/mock-2'
    },
    {
      reviewId: 'mock-3',
      reviewer: { displayName: 'Mike Davis', profilePhotoUrl: '' },
      starRating: 'FOUR',
      comment: 'Good work overall. The installation was done well, but there was a slight delay in starting the project. Communication could have been better during the wait, but the end result is great.',
      createTime: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
      updateTime: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
      name: 'accounts/123/locations/456/reviews/mock-3'
    },
    {
      reviewId: 'mock-4',
      reviewer: { displayName: 'Emily Brown', profilePhotoUrl: '' },
      starRating: 'TWO',
      comment: 'Disappointed with the experience. The work took much longer than quoted, and there were issues with cleanup. Had to call multiple times to get things resolved. The roof itself seems okay but the process was frustrating.',
      createTime: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString(),
      updateTime: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString(),
      name: 'accounts/123/locations/456/reviews/mock-4'
    },
    {
      reviewId: 'mock-5',
      reviewer: { displayName: 'Robert Wilson', profilePhotoUrl: '' },
      starRating: 'FIVE',
      comment: 'These guys are the real deal! Professional, punctual, and their attention to detail is impressive. They even spotted and fixed a potential issue we didn\'t know about. 10/10 would recommend!',
      createTime: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString(),
      updateTime: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString(),
      name: 'accounts/123/locations/456/reviews/mock-5'
    }
  ];
}

module.exports = {
  getAuthUrl,
  getTokenFromCode,
  isConnected,
  getAccounts,
  getLocations,
  getReviews,
  replyToReview,
  disconnect,
  getMockReviews
};
