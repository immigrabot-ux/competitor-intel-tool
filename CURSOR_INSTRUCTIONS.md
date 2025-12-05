# CURSOR AI INSTRUCTIONS

## Project Overview

Build an internal web application for competitor ad tracking and review management. This document provides everything needed to build the complete system.

## Core Documents

1. **README.md** - High-level project overview
2. **TECHNICAL_SPEC.md** - Detailed technical specifications, APIs, data structures
3. **IMPLEMENTATION_STEPS.md** - Step-by-step build guide with code examples
4. **UI_SPEC.md** - Complete frontend specification with HTML/CSS/JS

## Build Order

### Step 1: Project Setup
```bash
npm install
cp .env.example .env
# Fill in API keys in .env
```

### Step 2: Build Backend Services (in order)
1. `src/services/serper.js` - Serper API wrapper (see IMPLEMENTATION_STEPS.md Step 2.2)
2. `src/services/screenshot.js` - Puppeteer screenshot service (see Step 2.3)
3. `src/services/excel.js` - Excel file handling (see Step 2.4)
4. `src/services/adSearch.js` - Main orchestrator (see Step 2.5)

### Step 3: Build API Routes
1. `src/routes/ads.js` - Ad search endpoints (see Step 3.2)
2. `src/server.js` - Express setup (see Step 3.1)

### Step 4: Build Frontend
Copy the complete HTML/CSS/JS from UI_SPEC.md into:
- `public/index.html`
- `public/styles.css`
- `public/app.js`

### Step 5: Test
```bash
npm run dev
# Open http://localhost:3000
# Try searching "roofing company near me"
```

### Step 6: Add Review Manager
1. `src/services/google.js` - Google OAuth (see Step 5.1)
2. `src/services/ai.js` - Claude categorization (see Step 5.2)
3. `src/routes/reviews.js` - Review endpoints

## Key Technical Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| SERP API | Serper.dev | Cheapest, fast, reliable |
| Backend | Node.js + Express | Simple, widely known |
| Screenshots | Puppeteer | Industry standard |
| Excel | ExcelJS | Full xlsx support |
| AI | Claude API | Best for categorization |

## API Response Handling

### Serper API Response
Focus on the `ads` array in the response. Ignore `organic` results and `localResults` (these are Local Services Ads which the user does NOT want).

```javascript
// What we want
response.data.ads  // Array of PPC ads

// What we ignore
response.data.organic  // Organic results
response.data.localResults  // Local Services Ads (with photos, ratings)
```

### Data Flow
```
User Input (keyword + states)
    ↓
Loop through each state:
    ↓
    Call Serper API
    ↓
    For each ad found:
        ↓
        Take screenshot of landing URL
        ↓
        Store result
    ↓
Append all results to Excel file
    ↓
Return results to frontend
```

## Critical Requirements

1. **Only capture PPC ads** - Not Local Services Ads
2. **Excel on shared drive** - Must save to network path
3. **Screenshots next to Excel** - Same folder
4. **Real-time UI updates** - Show results as they come in
5. **Handle errors gracefully** - Don't crash on one failed screenshot

## Folder Structure to Create

```
competitor-intel-tool/
├── src/
│   ├── server.js
│   ├── routes/
│   │   ├── ads.js
│   │   └── reviews.js
│   ├── services/
│   │   ├── serper.js
│   │   ├── screenshot.js
│   │   ├── excel.js
│   │   ├── adSearch.js
│   │   ├── google.js
│   │   └── ai.js
│   └── utils/
│       └── locations.js
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── scripts/
│   ├── test-serper.js
│   └── test-screenshot.js
├── output/
│   └── screenshots/
├── .env
├── .env.example
├── package.json
└── README.md
```

## Testing Checklist

- [ ] Serper API returns ads for "roofing company near me" in RI
- [ ] Screenshots save to correct folder
- [ ] Excel file is created with correct columns
- [ ] UI displays results in real-time
- [ ] Multiple states can be searched at once
- [ ] Errors don't crash the app
- [ ] Empty results handled gracefully

## Common Issues & Solutions

| Issue | Solution |
|-------|----------|
| Puppeteer won't install | Run `npx puppeteer install` |
| Screenshots timeout | Increase SCREENSHOT_TIMEOUT in .env |
| Excel file locked | Close Excel before running |
| No ads returned | Some keywords have no ads - this is normal |
| Google OAuth fails | Check redirect URI matches exactly |

## When Complete

The user should be able to:
1. Open http://localhost:3000
2. Type any keyword
3. Check which states to search
4. Click Search
5. See ads appear on screen with all details
6. Find Excel file on shared drive with all data
7. Find screenshots in folder next to Excel
