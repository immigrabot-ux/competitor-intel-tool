# Technical Specification

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        WEB INTERFACE                            │
│  - Keyword input + state selection                              │
│  - Real-time results display                                    │
│  - Review dashboard                                             │
└─────────────────────────┬───────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│                        BACKEND SERVER                           │
│  - Express.js (Node) or FastAPI (Python)                        │
│  - Handles API orchestration                                    │
│  - Manages OAuth tokens                                         │
└───────┬─────────────────┬─────────────────┬─────────────────────┘
        │                 │                 │
        ▼                 ▼                 ▼
┌───────────────┐ ┌───────────────┐ ┌───────────────┐
│  SERPER API   │ │  PUPPETEER    │ │  GOOGLE       │
│  (Ad Data)    │ │  (Screenshots)│ │  BUSINESS API │
└───────────────┘ └───────────────┘ └───────────────┘
        │                 │                 │
        └────────────┬────┴─────────────────┘
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                     DATA LAYER                                  │
│  - Excel file on shared drive                                   │
│  - Screenshot folder                                            │
│  - Local SQLite for app state (optional)                        │
└─────────────────────────────────────────────────────────────────┘
```

## Module 1: Competitor Ad Tracker

### API: Serper.dev

**Endpoint:** `POST https://google.serper.dev/search`

**Request:**
```json
{
  "q": "roofing company near me",
  "location": "Providence, Rhode Island, United States",
  "gl": "us",
  "hl": "en",
  "num": 10
}
```

**Headers:**
```
X-API-KEY: your-api-key
Content-Type: application/json
```

**Response Structure (what we care about):**
```json
{
  "ads": [
    {
      "position": 1,
      "title": "East Coast Metal Roofing",
      "link": "https://www.eastcoastmetalroofing.com/...",
      "displayLink": "www.eastcoastmetalroofing.com",
      "description": "Winter Install Discount — Located in MA, NH...",
      "sitelinks": [
        {
          "title": "Pay 0% Interest for 12 Months",
          "link": "https://www.eastcoastmetalroofing.com/..."
        }
      ]
    }
  ]
}
```

### Location Mapping

Use these location strings for Serper API:

| State | Location String |
|-------|-----------------|
| RI | "Providence, Rhode Island, United States" |
| MA | "Boston, Massachusetts, United States" |
| CT | "Hartford, Connecticut, United States" |
| NH | "Manchester, New Hampshire, United States" |
| NJ | "Newark, New Jersey, United States" |

Note: Can also use more specific cities if needed.

### Screenshot Service

**Library:** Puppeteer (Node.js) or Playwright

**Process:**
1. Receive landing page URL
2. Launch headless browser
3. Navigate to URL
4. Wait for page load (networkidle)
5. Take full-page screenshot
6. Save as PNG with naming convention
7. Return file path

**Screenshot Naming Convention:**
```
{date}_{keyword-slug}_{position}_{domain}.png

Example:
2024-12-03_roofing-company-near-me_1_eastcoastmetalroofing.png
```

**Screenshot Settings:**
```javascript
{
  fullPage: true,
  type: 'png',
  timeout: 30000
}
```

### Excel Output Structure

**File:** `CompetitorAds.xlsx` on shared drive

**Columns:**

| Column | Type | Description |
|--------|------|-------------|
| A: Date | Date | When search was run |
| B: Time | Time | Timestamp |
| C: Keyword | String | Search term used |
| D: Location | String | State abbreviation |
| E: Position | Number | Ad position (1, 2, 3...) |
| F: Company | String | Advertiser name |
| G: Headline | String | Ad headline/title |
| H: Description | String | Ad description text |
| I: Display URL | String | Shown URL |
| J: Landing URL | String | Full destination URL with params |
| K: Sitelink 1 Title | String | First sitelink text |
| L: Sitelink 1 Desc | String | First sitelink description |
| M: Sitelink 1 URL | String | First sitelink destination |
| N: Sitelink 2 Title | String | Second sitelink text |
| O: Sitelink 2 Desc | String | Second sitelink description |
| P: Sitelink 2 URL | String | Second sitelink destination |
| Q: Sitelink 3 Title | String | Third sitelink text |
| R: Sitelink 3 Desc | String | Third sitelink description |
| S: Sitelink 3 URL | String | Third sitelink destination |
| T: Sitelink 4 Title | String | Fourth sitelink text |
| U: Sitelink 4 Desc | String | Fourth sitelink description |
| V: Sitelink 4 URL | String | Fourth sitelink destination |
| W: Screenshot File | String | Filename of screenshot |

**Excel Library:** 
- Node.js: `exceljs` or `xlsx`
- Python: `openpyxl`

---

## Module 2: Review Manager

### Google Business Profile API

**Authentication:** OAuth 2.0

**Scopes Required:**
```
https://www.googleapis.com/auth/business.manage
```

**Get Reviews Endpoint:**
```
GET https://mybusiness.googleapis.com/v4/accounts/{accountId}/locations/{locationId}/reviews
```

**Review Object Structure:**
```json
{
  "reviewId": "abc123",
  "reviewer": {
    "displayName": "John Smith",
    "profilePhotoUrl": "https://..."
  },
  "starRating": "FIVE",
  "comment": "Great service, would recommend!",
  "createTime": "2024-12-01T10:30:00Z",
  "updateTime": "2024-12-01T10:30:00Z",
  "reviewReply": {
    "comment": "Thank you!",
    "updateTime": "2024-12-02T08:00:00Z"
  }
}
```

**Star Rating Values:**
- ONE
- TWO
- THREE
- FOUR
- FIVE

### AI Categorization

**Service:** Claude API (Anthropic) or OpenAI

**Prompt Template:**
```
Analyze this customer review and return JSON with:
1. sentiment: "positive", "neutral", or "negative"
2. topics: array of relevant topics from this list:
   - quality
   - price
   - communication
   - timeliness
   - professionalism
   - cleanliness
   - warranty
   - customer_service
3. quotable: boolean - is this review good for marketing?
4. quote_snippet: if quotable, extract the best 1-2 sentence quote
5. needs_attention: boolean - does this need urgent response?
6. summary: one sentence summary of the review

Review: "{review_text}"

Return only valid JSON.
```

**Expected Response:**
```json
{
  "sentiment": "positive",
  "topics": ["quality", "professionalism", "timeliness"],
  "quotable": true,
  "quote_snippet": "They finished the job in one day and it looks amazing!",
  "needs_attention": false,
  "summary": "Customer praised quick completion and quality of work."
}
```

### Review Data Storage

**Option A:** Add to Excel file (separate sheet)
**Option B:** SQLite database (better for filtering/searching)

**Recommended: SQLite** with these tables:

```sql
CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  reviewer_name TEXT,
  star_rating INTEGER,
  comment TEXT,
  created_at DATETIME,
  sentiment TEXT,
  topics TEXT,  -- JSON array
  quotable BOOLEAN,
  quote_snippet TEXT,
  needs_attention BOOLEAN,
  summary TEXT,
  synced_at DATETIME
);
```

---

## Configuration

**Environment Variables (.env file):**
```
# Serper API
SERPER_API_KEY=your-serper-api-key

# Google OAuth
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/callback

# Claude API (for review categorization)
ANTHROPIC_API_KEY=your-anthropic-key

# File Paths
EXCEL_OUTPUT_PATH=/path/to/shared/drive/CompetitorAds.xlsx
SCREENSHOT_FOLDER=/path/to/shared/drive/screenshots/

# App Settings
PORT=3000
```

---

## Error Handling

### SERP API Errors
- Rate limited: Wait and retry with exponential backoff
- Invalid API key: Show clear error message
- No ads found: Log as success with 0 results, don't treat as error

### Screenshot Errors
- Timeout: Skip screenshot, log error, continue with other data
- Page not found (404): Save error state, note in Excel
- SSL errors: Try with ignoreHTTPSErrors: true

### Google API Errors
- Token expired: Refresh automatically
- Rate limited: Queue and retry
- No access: Prompt for re-authorization

---

## Performance Considerations

### Parallel Processing
- Run searches for multiple locations in parallel
- Take screenshots in parallel (limit to 3-5 concurrent)
- Use connection pooling for API calls

### Caching
- Cache API responses for 1 hour to avoid duplicate calls
- Don't re-screenshot same URL within 24 hours unless forced

### Rate Limits
- Serper: Varies by plan, typically 1000+/day
- Google Business API: 60 requests/minute
- Add delays between requests to stay safe
