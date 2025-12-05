# Implementation Steps

## Prerequisites

Before starting, ensure you have:
- [ ] Node.js 18+ installed (or Python 3.10+)
- [ ] Access to shared network drive path
- [ ] Credit card for API signups

---

## Phase 1: API Setup (Day 1)

### Step 1.1: Get Serper API Key

1. Go to https://serper.dev
2. Sign up for account
3. Choose plan (Developer plan: $50 for 2,500 searches)
4. Copy API key from dashboard
5. Save to `.env` file as `SERPER_API_KEY`

### Step 1.2: Test Serper API

Create a test script to verify it works:

```javascript
// test-serper.js
const axios = require('axios');

async function testSearch() {
  const response = await axios.post(
    'https://google.serper.dev/search',
    {
      q: 'roofing company near me',
      location: 'Providence, Rhode Island, United States',
      gl: 'us',
      hl: 'en',
      num: 10
    },
    {
      headers: {
        'X-API-KEY': process.env.SERPER_API_KEY,
        'Content-Type': 'application/json'
      }
    }
  );
  
  console.log('Ads found:', response.data.ads?.length || 0);
  console.log(JSON.stringify(response.data.ads, null, 2));
}

testSearch();
```

Run it: `node test-serper.js`

Verify you see ads in the response.

### Step 1.3: Set Up Google Cloud Project (for Review Manager)

1. Go to https://console.cloud.google.com
2. Create new project: "Competitor Intel Tool"
3. Enable APIs:
   - Google Business Profile API
   - Google My Business API
4. Create OAuth 2.0 credentials:
   - Application type: Web application
   - Authorized redirect URI: `http://localhost:3000/auth/callback`
5. Download credentials JSON
6. Copy Client ID and Secret to `.env` file

### Step 1.4: Get Claude API Key (for review categorization)

1. Go to https://console.anthropic.com
2. Create account / sign in
3. Generate API key
4. Save to `.env` file as `ANTHROPIC_API_KEY`

---

## Phase 2: Build Core Engine (Days 2-4)

### Step 2.1: Project Setup

```bash
mkdir competitor-intel-tool
cd competitor-intel-tool
npm init -y
npm install express axios puppeteer exceljs dotenv cors
npm install -D nodemon
```

Create folder structure:
```
competitor-intel-tool/
├── src/
│   ├── server.js           # Main Express server
│   ├── routes/
│   │   ├── ads.js          # Ad search endpoints
│   │   └── reviews.js      # Review endpoints
│   ├── services/
│   │   ├── serper.js       # Serper API wrapper
│   │   ├── screenshot.js   # Puppeteer screenshot service
│   │   ├── excel.js        # Excel read/write
│   │   ├── google.js       # Google Business API
│   │   └── ai.js           # Claude categorization
│   └── utils/
│       ├── locations.js    # Location mappings
│       └── helpers.js      # Utility functions
├── public/                  # Frontend files
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── .env
├── package.json
└── README.md
```

### Step 2.2: Build Serper Service

```javascript
// src/services/serper.js
const axios = require('axios');

const LOCATIONS = {
  'RI': 'Providence, Rhode Island, United States',
  'MA': 'Boston, Massachusetts, United States',
  'CT': 'Hartford, Connecticut, United States',
  'NH': 'Manchester, New Hampshire, United States',
  'NJ': 'Newark, New Jersey, United States'
};

async function searchAds(keyword, stateCode) {
  const location = LOCATIONS[stateCode];
  
  if (!location) {
    throw new Error(`Unknown state code: ${stateCode}`);
  }
  
  const response = await axios.post(
    'https://google.serper.dev/search',
    {
      q: keyword,
      location: location,
      gl: 'us',
      hl: 'en',
      num: 10
    },
    {
      headers: {
        'X-API-KEY': process.env.SERPER_API_KEY,
        'Content-Type': 'application/json'
      }
    }
  );
  
  // Extract only the ads (PPC results)
  const ads = response.data.ads || [];
  
  return ads.map((ad, index) => ({
    position: index + 1,
    company: extractCompanyName(ad.title),
    headline: ad.title,
    description: ad.description || '',
    displayUrl: ad.displayLink || '',
    landingUrl: ad.link || '',
    sitelinks: ad.sitelinks || []
  }));
}

function extractCompanyName(title) {
  // Usually company name is before any separator
  return title.split('|')[0].split('-')[0].trim();
}

module.exports = { searchAds, LOCATIONS };
```

### Step 2.3: Build Screenshot Service

```javascript
// src/services/screenshot.js
const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

let browser = null;

async function initBrowser() {
  if (!browser) {
    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
  }
  return browser;
}

async function takeScreenshot(url, filename) {
  const browser = await initBrowser();
  const page = await browser.newPage();
  
  try {
    // Set viewport to desktop size
    await page.setViewport({ width: 1440, height: 900 });
    
    // Navigate with timeout
    await page.goto(url, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });
    
    // Wait a bit for any animations
    await page.waitForTimeout(2000);
    
    // Ensure screenshot folder exists
    const screenshotFolder = process.env.SCREENSHOT_FOLDER;
    if (!fs.existsSync(screenshotFolder)) {
      fs.mkdirSync(screenshotFolder, { recursive: true });
    }
    
    const filepath = path.join(screenshotFolder, filename);
    
    // Take screenshot
    await page.screenshot({
      path: filepath,
      fullPage: true,
      type: 'png'
    });
    
    return filename;
    
  } catch (error) {
    console.error(`Screenshot failed for ${url}:`, error.message);
    return null;
  } finally {
    await page.close();
  }
}

function generateFilename(keyword, position, domain) {
  const date = new Date().toISOString().split('T')[0];
  const keywordSlug = keyword.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const domainSlug = domain.replace(/^www\./, '').replace(/\.[^.]+$/, '');
  
  return `${date}_${keywordSlug}_${position}_${domainSlug}.png`;
}

async function closeBrowser() {
  if (browser) {
    await browser.close();
    browser = null;
  }
}

module.exports = { takeScreenshot, generateFilename, closeBrowser };
```

### Step 2.4: Build Excel Service

```javascript
// src/services/excel.js
const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

const HEADERS = [
  'Date', 'Time', 'Keyword', 'Location', 'Position',
  'Company', 'Headline', 'Description', 'Display URL', 'Landing URL',
  'Sitelink 1 Title', 'Sitelink 1 Desc', 'Sitelink 1 URL',
  'Sitelink 2 Title', 'Sitelink 2 Desc', 'Sitelink 2 URL',
  'Sitelink 3 Title', 'Sitelink 3 Desc', 'Sitelink 3 URL',
  'Sitelink 4 Title', 'Sitelink 4 Desc', 'Sitelink 4 URL',
  'Screenshot File'
];

async function appendToExcel(data) {
  const filepath = process.env.EXCEL_OUTPUT_PATH;
  
  let workbook;
  let worksheet;
  
  // Check if file exists
  if (fs.existsSync(filepath)) {
    workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filepath);
    worksheet = workbook.getWorksheet('Competitor Ads');
  } else {
    workbook = new ExcelJS.Workbook();
    worksheet = workbook.addWorksheet('Competitor Ads');
    
    // Add headers
    worksheet.addRow(HEADERS);
    
    // Style headers
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' }
    };
  }
  
  // Add data rows
  for (const row of data) {
    const now = new Date();
    
    const rowData = [
      now.toLocaleDateString(),
      now.toLocaleTimeString(),
      row.keyword,
      row.location,
      row.position,
      row.company,
      row.headline,
      row.description,
      row.displayUrl,
      row.landingUrl,
      row.sitelinks[0]?.title || '',
      row.sitelinks[0]?.description || '',
      row.sitelinks[0]?.link || '',
      row.sitelinks[1]?.title || '',
      row.sitelinks[1]?.description || '',
      row.sitelinks[1]?.link || '',
      row.sitelinks[2]?.title || '',
      row.sitelinks[2]?.description || '',
      row.sitelinks[2]?.link || '',
      row.sitelinks[3]?.title || '',
      row.sitelinks[3]?.description || '',
      row.sitelinks[3]?.link || '',
      row.screenshotFile || ''
    ];
    
    worksheet.addRow(rowData);
  }
  
  // Auto-fit columns
  worksheet.columns.forEach(column => {
    column.width = 25;
  });
  
  // Save
  await workbook.xlsx.writeFile(filepath);
  
  return filepath;
}

module.exports = { appendToExcel };
```

### Step 2.5: Build Main Search Orchestrator

```javascript
// src/services/adSearch.js
const { searchAds } = require('./serper');
const { takeScreenshot, generateFilename } = require('./screenshot');
const { appendToExcel } = require('./excel');

async function runFullSearch(keyword, states, onProgress) {
  const allResults = [];
  
  for (const state of states) {
    onProgress?.({ status: 'searching', state, keyword });
    
    try {
      const ads = await searchAds(keyword, state);
      
      for (const ad of ads) {
        onProgress?.({ 
          status: 'found_ad', 
          state, 
          position: ad.position, 
          company: ad.company 
        });
        
        // Take screenshot
        onProgress?.({ status: 'screenshotting', url: ad.landingUrl });
        
        const filename = generateFilename(
          keyword, 
          ad.position, 
          ad.displayUrl
        );
        
        const screenshotFile = await takeScreenshot(ad.landingUrl, filename);
        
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
  
  // Save to Excel
  if (allResults.length > 0) {
    onProgress?.({ status: 'saving' });
    await appendToExcel(allResults);
  }
  
  onProgress?.({ status: 'complete', totalAds: allResults.length });
  
  return allResults;
}

module.exports = { runFullSearch };
```

---

## Phase 3: Build API Routes (Day 5)

### Step 3.1: Express Server Setup

```javascript
// src/server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const adsRoutes = require('./routes/ads');
const reviewsRoutes = require('./routes/reviews');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

app.use('/api/ads', adsRoutes);
app.use('/api/reviews', reviewsRoutes);

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
```

### Step 3.2: Ads API Route

```javascript
// src/routes/ads.js
const express = require('express');
const router = express.Router();
const { runFullSearch } = require('../services/adSearch');

// POST /api/ads/search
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

module.exports = router;
```

---

## Phase 4: Build Frontend (Days 6-7)

See `UI_SPEC.md` for complete frontend implementation.

---

## Phase 5: Review Manager (Days 8-10)

### Step 5.1: Google OAuth Flow

```javascript
// src/services/google.js
const { google } = require('googleapis');

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI
);

function getAuthUrl() {
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/business.manage']
  });
}

async function getTokenFromCode(code) {
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);
  return tokens;
}

async function getReviews(accountId, locationId) {
  const mybusiness = google.mybusiness({ version: 'v4', auth: oauth2Client });
  
  const response = await mybusiness.accounts.locations.reviews.list({
    parent: `accounts/${accountId}/locations/${locationId}`
  });
  
  return response.data.reviews || [];
}

module.exports = { getAuthUrl, getTokenFromCode, getReviews, oauth2Client };
```

### Step 5.2: AI Categorization

```javascript
// src/services/ai.js
const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

async function categorizeReview(reviewText) {
  const response = await client.messages.create({
    model: 'claude-3-haiku-20240307',
    max_tokens: 500,
    messages: [
      {
        role: 'user',
        content: `Analyze this customer review and return JSON with:
1. sentiment: "positive", "neutral", or "negative"
2. topics: array from [quality, price, communication, timeliness, professionalism, cleanliness, warranty, customer_service]
3. quotable: boolean - good for marketing?
4. quote_snippet: if quotable, the best 1-2 sentence quote
5. needs_attention: boolean - needs urgent response?
6. summary: one sentence summary

Review: "${reviewText}"

Return only valid JSON, no other text.`
      }
    ]
  });
  
  const jsonText = response.content[0].text;
  return JSON.parse(jsonText);
}

module.exports = { categorizeReview };
```

---

## Phase 6: Testing & Polish (Days 11-12)

### Step 6.1: Test Checklist

- [ ] Search with single keyword, single state
- [ ] Search with single keyword, all states
- [ ] Verify Excel file is created correctly
- [ ] Verify screenshots are saved
- [ ] Test with keyword that has no ads
- [ ] Test network error handling
- [ ] Test with very long keyword
- [ ] Verify UI shows loading states
- [ ] Verify UI shows errors clearly
- [ ] Test Google OAuth flow
- [ ] Test review categorization

### Step 6.2: Error Messages

Make sure these are user-friendly:
- "No ads found for this keyword in {state}"
- "Could not capture screenshot for {url}"
- "Search failed - please try again"
- "Please check your API key"
- "Connection to Google lost - please re-authorize"

---

## Deployment Options

### Option A: Run on Local Machine
- Run `npm start` on any office computer
- Access via `http://localhost:3000`
- Simplest option for small team

### Option B: Internal Server
- Deploy to company server
- Access via internal IP: `http://192.168.x.x:3000`
- Always available, don't need to start manually

### Option C: Cloud (if needed later)
- Deploy to DigitalOcean, Railway, or similar
- ~$20/month
- Accessible from anywhere

---

## Maintenance

### Weekly
- Check API usage on Serper dashboard
- Review any errors in console logs

### Monthly
- Check Google OAuth token (may need refresh)
- Archive old screenshots if storage fills up
- Review Excel file size

### As Needed
- Add new states to location mapping
- Adjust screenshot timing if pages load slowly
- Update AI prompt if categorization needs improvement
