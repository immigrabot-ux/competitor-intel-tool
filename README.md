# Competitor Intelligence Tool

A powerful local tool for tracking competitor Google Ads and managing Google Business reviews with AI-powered analysis.

## Features

### 1. Ad Tracker
- **Multi-keyword batch search** - Search multiple keywords at once
- **Live location detection** - Uses Chrome's GPS for accurate local results
- **Custom location search** - Search from any address using Mapbox geocoding
- **Screenshot capture** - Automatically captures ad and landing page screenshots
- **Competitor analysis** - Track ad positions, headlines, descriptions, and sitelinks

### 2. Review Manager
- **Google Maps scraping** - Import reviews from any Google Maps business URL
- **AI-powered categorization** - Automatically categorizes reviews using Claude AI
- **Marketing Gold detection** - Identifies quotable reviews for marketing
- **Social Media Ready filter** - Finds reviews perfect for social media with:
  - Story Score (1-10) - How compelling is the narrative?
  - Specificity Score (1-10) - Does it mention specific details?
  - Emotional Impact (1-10) - How emotionally engaging?
  - Suggested headlines and platform recommendations
- **Needs Attention alerts** - Flags negative reviews requiring response
- **AI response suggestions** - Generate professional responses to reviews
- **Copy for Social** - One-click copy formatted for social media posts

## Prerequisites

- **Node.js** >= 18.0.0
- **Google Chrome** - Required for Puppeteer-based scraping
- **API Keys** (see Configuration section)

## Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/competitor-intel-tool.git
   cd competitor-intel-tool
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Create environment file**
   ```bash
   cp .env.example .env
   ```

4. **Configure your API keys** (see Configuration section below)

5. **Start the server**
   ```bash
   npm start
   ```

6. **Open in browser**
   ```
   http://localhost:3000
   ```

## Configuration

Create a `.env` file in the root directory with the following variables:

```env
# Required for Ad Tracker
SERPER_API_KEY=your_serper_api_key

# Required for Review AI Analysis
ANTHROPIC_API_KEY=your_anthropic_api_key

# Required for Address Autocomplete (Ad Tracker)
MAPBOX_TOKEN=your_mapbox_token

# Optional: Google Business API (for direct API access)
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/reviews/callback
```

### Getting API Keys

#### Serper API (Required for Ad Tracker)
1. Go to [serper.dev](https://serper.dev)
2. Sign up for an account
3. Get your API key from the dashboard
4. Free tier includes 2,500 searches/month

#### Anthropic API (Required for Review Analysis)
1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Create an account and add billing
3. Generate an API key
4. Uses Claude 3 Haiku for cost-effective analysis

#### Mapbox Token (Required for Address Search)
1. Go to [mapbox.com](https://www.mapbox.com)
2. Create a free account
3. Get your default public token from Account > Tokens
4. Free tier includes 100,000 requests/month

## Usage

### Ad Tracker

1. Click the **"Ad Tracker"** tab
2. Enter keywords (one per line):
   ```
   roofing near me
   roof repair
   roofing contractors
   ```
3. Choose location method:
   - **Live location** (default) - Uses your browser's GPS
   - **Custom address** - Uncheck live location and enter any address
4. Click **"Search All"**
5. View results with:
   - Ad position and type
   - Company name and headline
   - Description and display URL
   - Sitelinks (if available)
   - Screenshots (Ad and Landing page)

### Review Manager

1. Click the **"Reviews"** tab
2. Import reviews:
   - **From Google Maps URL**: Paste your business URL and click "Import Reviews"
   - **Demo mode**: Click "Use Demo Reviews" to test with sample data
3. Browse reviews using filters:
   - **Social Media Ready** - Reviews perfect for social media
   - **Marketing Gold** - Highly quotable positive reviews
   - **Needs Attention** - Negative reviews requiring response
   - **By Topic** - Filter by detected topics (quality, price, etc.)
4. For social-worthy reviews:
   - View story score, specificity, and emotional impact ratings
   - See suggested headline and platform
   - Click **"Copy for Social"** to copy formatted text

## Project Structure

```
competitor-intel-tool/
├── public/                 # Frontend files
│   ├── index.html         # Main HTML
│   ├── app.js             # Frontend JavaScript
│   └── styles.css         # Styles
├── src/
│   ├── server.js          # Express server
│   ├── routes/
│   │   ├── ads.js         # Ad tracker API routes
│   │   └── reviews.js     # Review manager API routes
│   └── services/
│       ├── adSearch.js    # Ad search orchestration
│       ├── ai.js          # Claude AI integration
│       ├── scraper.js     # Google Ads scraper (Puppeteer)
│       ├── serper.js      # Serper API client
│       ├── reviewScraper.js # Google Maps review scraper
│       ├── screenshot.js  # Screenshot capture
│       └── geocode.js     # Location services
├── chrome-extension/      # Chrome extension for live location
├── data/                  # Stored data (gitignored)
│   └── reviews.json       # Cached reviews
├── screenshots/           # Captured screenshots (gitignored)
├── .env                   # Environment variables (gitignored)
├── .env.example           # Example environment file
└── package.json
```

## API Endpoints

### Ad Tracker
- `POST /api/ads/search-batch` - Batch keyword search
- `GET /api/screenshots/:filename` - Serve screenshot images

### Review Manager
- `GET /api/reviews` - Get reviews (with filters)
- `GET /api/reviews/stats` - Get review statistics
- `GET /api/reviews/status` - Check connection status
- `POST /api/reviews/scrape-maps` - Scrape from Google Maps URL
- `POST /api/reviews/sync` - Sync reviews (mock or API)
- `POST /api/reviews/:id/suggest-response` - Generate AI response
- `POST /api/reviews/disconnect` - Clear all reviews

## Troubleshooting

### "Puppeteer failed to launch Chrome"
- Make sure Google Chrome is installed
- On Mac, Chrome should be at `/Applications/Google Chrome.app`
- On Windows, check `C:\Program Files\Google\Chrome\Application\chrome.exe`

### "ANTHROPIC_API_KEY not found"
- Ensure your `.env` file exists and contains `ANTHROPIC_API_KEY=your_key`
- Restart the server after adding the key

### "No reviews found after scraping"
- Some businesses may have anti-scraping protections
- Try using a different Google Maps URL format
- Check the terminal for error messages

### Screenshots not loading
- Ensure the `screenshots/` directory exists
- Check that Puppeteer has permission to write files
- View server logs for screenshot capture errors

## Development

```bash
# Run with auto-reload
npm run dev

# Test Serper API
npm run test:serper

# Test screenshot capture
npm run test:screenshot
```

## Security Notes

- This tool is designed for **local use only**
- API keys are stored in `.env` and never exposed to the frontend
- Review data is stored locally in `data/reviews.json`
- Screenshots are stored locally in `screenshots/`

## License

Private - Internal Use Only
