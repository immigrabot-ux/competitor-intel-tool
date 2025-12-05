# UI Specification

## Design Principles

- Clean, simple, not cluttered
- Non-technical users
- Results visible immediately as they load
- Clear feedback on what's happening

---

## Layout

```
┌─────────────────────────────────────────────────────────────────────────┐
│  COMPETITOR INTELLIGENCE TOOL                          [Ad Tracker] [Reviews]│
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│                         AD TRACKER VIEW                                 │
│                                                                         │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │  Enter keyword: [roofing company near me              ] [SEARCH]│   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                                                         │
│  Locations:  ☑ RI   ☑ MA   ☑ CT   ☑ NH   ☑ NJ                         │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│  STATUS: Searching MA... (2/5 states complete)                          │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  RESULTS                                                                │
│                                                                         │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │ #1 │ RI │ East Coast Metal Roofing                              │   │
│  │────┼────┼───────────────────────────────────────────────────────│   │
│  │ Headline: East Coast Metal Roofing                              │   │
│  │ Description: Winter Install Discount — Located in MA, NH, CT... │   │
│  │ URL: eastcoastmetalroofing.com                                  │   │
│  │ Sitelinks: Pay 0% Interest | Free Estimate | Our Work          │   │
│  │ Screenshot: ✓ Captured                              [View]      │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                                                         │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │ #2 │ RI │ Guimauto Construction                                 │   │
│  │ ...                                                             │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│  ✓ Saved to CompetitorAds.xlsx │ 12 ads found │ 12 screenshots         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Review Manager View

```
┌─────────────────────────────────────────────────────────────────────────┐
│  COMPETITOR INTELLIGENCE TOOL                          [Ad Tracker] [Reviews]│
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│                         REVIEW MANAGER                                  │
│                                                                         │
│  Filter: [All ▼]  Sort by: [Newest ▼]       [Sync New Reviews]         │
│                                                                         │
│  ┌──────────────────────┬──────────────────────────────────────────┐   │
│  │                      │                                          │   │
│  │  MARKETING GOLD (24) │  ★★★★★ "They finished the job in one    │   │
│  │  ──────────────────  │  day and it looks absolutely amazing!    │   │
│  │  Needs Attention (3) │  The crew was professional and cleaned   │   │
│  │                      │  up everything."                         │   │
│  │  All Reviews (156)   │                                          │   │
│  │                      │  — John S., Dec 1, 2024                  │   │
│  │                      │                                          │   │
│  │  BY TOPIC:           │  Topics: quality, professionalism        │   │
│  │  Quality (45)        │                                          │   │
│  │  Communication (32)  │  [Copy Quote] [View Full] [Mark Used]    │   │
│  │  Timeliness (28)     │                                          │   │
│  │  Price (19)          ├──────────────────────────────────────────│   │
│  │                      │                                          │   │
│  │                      │  ★★★★★ "Best roofing experience we've   │   │
│  │                      │  ever had. Fair price and great work."   │   │
│  │                      │                                          │   │
│  └──────────────────────┴──────────────────────────────────────────┘   │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Complete Frontend Code

### HTML (public/index.html)

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Competitor Intelligence Tool</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <div class="container">
    <header>
      <h1>Competitor Intelligence Tool</h1>
      <nav>
        <button class="tab active" data-view="ads">Ad Tracker</button>
        <button class="tab" data-view="reviews">Reviews</button>
      </nav>
    </header>

    <!-- Ad Tracker View -->
    <main id="ads-view" class="view active">
      <section class="search-section">
        <div class="search-box">
          <input 
            type="text" 
            id="keyword-input" 
            placeholder="Enter keyword (e.g., roofing company near me)"
          >
          <button id="search-btn">Search</button>
        </div>
        
        <div class="locations">
          <label><input type="checkbox" value="RI" checked> Rhode Island</label>
          <label><input type="checkbox" value="MA" checked> Massachusetts</label>
          <label><input type="checkbox" value="CT" checked> Connecticut</label>
          <label><input type="checkbox" value="NH" checked> New Hampshire</label>
          <label><input type="checkbox" value="NJ" checked> New Jersey</label>
        </div>
      </section>

      <section id="status-section" class="status-section hidden">
        <div class="status-text">Ready</div>
        <div class="progress-bar">
          <div class="progress-fill"></div>
        </div>
      </section>

      <section id="results-section" class="results-section">
        <div id="results-container"></div>
      </section>

      <section id="summary-section" class="summary-section hidden">
        <span class="summary-text"></span>
      </section>
    </main>

    <!-- Reviews View -->
    <main id="reviews-view" class="view">
      <section class="reviews-header">
        <div class="filters">
          <select id="review-filter">
            <option value="all">All Reviews</option>
            <option value="gold">Marketing Gold</option>
            <option value="attention">Needs Attention</option>
          </select>
          <select id="review-sort">
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="rating-high">Highest Rating</option>
            <option value="rating-low">Lowest Rating</option>
          </select>
        </div>
        <button id="sync-reviews-btn">Sync New Reviews</button>
      </section>

      <section class="reviews-layout">
        <aside class="reviews-sidebar">
          <div class="sidebar-item active" data-filter="gold">
            Marketing Gold <span class="count">0</span>
          </div>
          <div class="sidebar-item" data-filter="attention">
            Needs Attention <span class="count">0</span>
          </div>
          <div class="sidebar-item" data-filter="all">
            All Reviews <span class="count">0</span>
          </div>
          <hr>
          <div class="sidebar-header">By Topic</div>
          <div id="topic-filters"></div>
        </aside>
        
        <div id="reviews-container" class="reviews-list">
          <p class="empty-state">Connect your Google Business Profile to see reviews.</p>
        </div>
      </section>
    </main>
  </div>

  <script src="app.js"></script>
</body>
</html>
```

### CSS (public/styles.css)

```css
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
  background: #f5f5f5;
  color: #333;
  line-height: 1.5;
}

.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

/* Header */
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
  padding-bottom: 20px;
  border-bottom: 2px solid #e0e0e0;
}

header h1 {
  font-size: 24px;
  color: #1a1a1a;
}

nav {
  display: flex;
  gap: 10px;
}

.tab {
  padding: 10px 20px;
  border: none;
  background: #e0e0e0;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}

.tab:hover {
  background: #d0d0d0;
}

.tab.active {
  background: #2563eb;
  color: white;
}

/* Views */
.view {
  display: none;
}

.view.active {
  display: block;
}

/* Search Section */
.search-section {
  background: white;
  padding: 24px;
  border-radius: 8px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
  margin-bottom: 20px;
}

.search-box {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.search-box input {
  flex: 1;
  padding: 12px 16px;
  font-size: 16px;
  border: 2px solid #e0e0e0;
  border-radius: 6px;
  outline: none;
  transition: border-color 0.2s;
}

.search-box input:focus {
  border-color: #2563eb;
}

.search-box button {
  padding: 12px 32px;
  background: #2563eb;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s;
}

.search-box button:hover {
  background: #1d4ed8;
}

.search-box button:disabled {
  background: #93c5fd;
  cursor: not-allowed;
}

.locations {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}

.locations label {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.locations input[type="checkbox"] {
  width: 18px;
  height: 18px;
  cursor: pointer;
}

/* Status Section */
.status-section {
  background: #f0f9ff;
  padding: 16px 24px;
  border-radius: 8px;
  margin-bottom: 20px;
  border: 1px solid #bae6fd;
}

.status-section.hidden {
  display: none;
}

.status-text {
  font-size: 14px;
  color: #0369a1;
  margin-bottom: 8px;
}

.progress-bar {
  height: 6px;
  background: #e0e0e0;
  border-radius: 3px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: #2563eb;
  width: 0%;
  transition: width 0.3s;
}

/* Results Section */
.results-section {
  margin-bottom: 20px;
}

.result-card {
  background: white;
  border-radius: 8px;
  padding: 20px;
  margin-bottom: 16px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
}

.result-header {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #e0e0e0;
}

.position-badge {
  background: #2563eb;
  color: white;
  padding: 4px 10px;
  border-radius: 4px;
  font-weight: 600;
  font-size: 14px;
}

.location-badge {
  background: #e0e0e0;
  padding: 4px 10px;
  border-radius: 4px;
  font-size: 14px;
}

.company-name {
  font-size: 18px;
  font-weight: 600;
  color: #1a1a1a;
}

.result-body {
  display: grid;
  gap: 8px;
}

.result-row {
  display: grid;
  grid-template-columns: 100px 1fr;
  gap: 12px;
}

.result-label {
  font-size: 13px;
  color: #666;
  font-weight: 500;
}

.result-value {
  font-size: 14px;
  color: #333;
  word-break: break-word;
}

.sitelinks {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.sitelink-tag {
  background: #f0f0f0;
  padding: 4px 10px;
  border-radius: 4px;
  font-size: 13px;
}

.screenshot-status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.screenshot-status.success {
  color: #16a34a;
}

.screenshot-status.pending {
  color: #ca8a04;
}

.screenshot-status.error {
  color: #dc2626;
}

.view-screenshot-btn {
  padding: 4px 12px;
  background: #f0f0f0;
  border: none;
  border-radius: 4px;
  font-size: 13px;
  cursor: pointer;
}

.view-screenshot-btn:hover {
  background: #e0e0e0;
}

/* Summary Section */
.summary-section {
  background: #f0fdf4;
  padding: 16px 24px;
  border-radius: 8px;
  border: 1px solid #bbf7d0;
}

.summary-section.hidden {
  display: none;
}

.summary-text {
  color: #166534;
  font-weight: 500;
}

/* Reviews View */
.reviews-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.filters {
  display: flex;
  gap: 12px;
}

.filters select {
  padding: 10px 16px;
  border: 2px solid #e0e0e0;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
}

#sync-reviews-btn {
  padding: 10px 20px;
  background: #2563eb;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
}

.reviews-layout {
  display: grid;
  grid-template-columns: 200px 1fr;
  gap: 20px;
}

.reviews-sidebar {
  background: white;
  border-radius: 8px;
  padding: 16px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
  height: fit-content;
}

.sidebar-item {
  padding: 10px 12px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.sidebar-item:hover {
  background: #f5f5f5;
}

.sidebar-item.active {
  background: #eff6ff;
  color: #2563eb;
}

.sidebar-item .count {
  background: #e0e0e0;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 12px;
}

.sidebar-header {
  font-size: 12px;
  text-transform: uppercase;
  color: #666;
  padding: 8px 12px;
  margin-top: 8px;
}

.reviews-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.review-card {
  background: white;
  border-radius: 8px;
  padding: 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
}

.review-stars {
  color: #fbbf24;
  font-size: 18px;
  margin-bottom: 8px;
}

.review-text {
  font-size: 15px;
  line-height: 1.6;
  margin-bottom: 12px;
}

.review-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: #666;
  font-size: 13px;
}

.review-topics {
  display: flex;
  gap: 6px;
}

.topic-tag {
  background: #eff6ff;
  color: #2563eb;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.review-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #e0e0e0;
}

.review-actions button {
  padding: 6px 12px;
  border: 1px solid #e0e0e0;
  background: white;
  border-radius: 4px;
  font-size: 13px;
  cursor: pointer;
}

.review-actions button:hover {
  background: #f5f5f5;
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
  color: #666;
}

/* Utility */
.hidden {
  display: none !important;
}

hr {
  border: none;
  border-top: 1px solid #e0e0e0;
  margin: 12px 0;
}
```

### JavaScript (public/app.js)

```javascript
// State
let isSearching = false;
let results = [];

// DOM Elements
const keywordInput = document.getElementById('keyword-input');
const searchBtn = document.getElementById('search-btn');
const statusSection = document.getElementById('status-section');
const statusText = statusSection.querySelector('.status-text');
const progressFill = statusSection.querySelector('.progress-fill');
const resultsContainer = document.getElementById('results-container');
const summarySection = document.getElementById('summary-section');
const summaryText = summarySection.querySelector('.summary-text');

// Tab switching
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    
    tab.classList.add('active');
    document.getElementById(`${tab.dataset.view}-view`).classList.add('active');
  });
});

// Get selected locations
function getSelectedLocations() {
  const checkboxes = document.querySelectorAll('.locations input[type="checkbox"]:checked');
  return Array.from(checkboxes).map(cb => cb.value);
}

// Search handler
searchBtn.addEventListener('click', async () => {
  const keyword = keywordInput.value.trim();
  const locations = getSelectedLocations();
  
  if (!keyword) {
    alert('Please enter a keyword');
    return;
  }
  
  if (locations.length === 0) {
    alert('Please select at least one location');
    return;
  }
  
  await runSearch(keyword, locations);
});

// Enter key handler
keywordInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    searchBtn.click();
  }
});

// Main search function
async function runSearch(keyword, locations) {
  isSearching = true;
  results = [];
  
  // Update UI
  searchBtn.disabled = true;
  searchBtn.textContent = 'Searching...';
  statusSection.classList.remove('hidden');
  summarySection.classList.add('hidden');
  resultsContainer.innerHTML = '';
  
  try {
    const response = await fetch('/api/ads/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ keyword, states: locations })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Search failed');
    }
    
    results = data.results;
    
    // Render results
    renderResults(results);
    
    // Show summary
    summarySection.classList.remove('hidden');
    summaryText.textContent = `✓ Saved to CompetitorAds.xlsx | ${results.length} ads found | ${results.filter(r => r.screenshotFile).length} screenshots`;
    
    statusSection.classList.add('hidden');
    
  } catch (error) {
    statusText.textContent = `Error: ${error.message}`;
    statusSection.style.background = '#fef2f2';
    statusSection.style.borderColor = '#fecaca';
    statusText.style.color = '#dc2626';
  } finally {
    isSearching = false;
    searchBtn.disabled = false;
    searchBtn.textContent = 'Search';
  }
}

// Render results
function renderResults(results) {
  if (results.length === 0) {
    resultsContainer.innerHTML = '<p class="empty-state">No ads found for this keyword.</p>';
    return;
  }
  
  resultsContainer.innerHTML = results.map(result => `
    <div class="result-card">
      <div class="result-header">
        <span class="position-badge">#${result.position}</span>
        <span class="location-badge">${result.location}</span>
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
        <div class="result-row">
          <span class="result-label">Screenshot</span>
          <span class="screenshot-status ${result.screenshotFile ? 'success' : 'error'}">
            ${result.screenshotFile ? '✓ Captured' : '✗ Failed'}
            ${result.screenshotFile ? `<button class="view-screenshot-btn" onclick="viewScreenshot('${result.screenshotFile}')">View</button>` : ''}
          </span>
        </div>
      </div>
    </div>
  `).join('');
}

// View screenshot
function viewScreenshot(filename) {
  window.open(`/screenshots/${filename}`, '_blank');
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Reviews functionality (placeholder - implement based on review manager spec)
document.getElementById('sync-reviews-btn')?.addEventListener('click', () => {
  alert('Review sync will be implemented with Google Business Profile connection.');
});
```

---

## Color Scheme

| Element | Color | Hex |
|---------|-------|-----|
| Primary (buttons, active) | Blue | #2563eb |
| Primary hover | Darker blue | #1d4ed8 |
| Background | Light gray | #f5f5f5 |
| Cards | White | #ffffff |
| Text primary | Dark gray | #333333 |
| Text secondary | Medium gray | #666666 |
| Borders | Light gray | #e0e0e0 |
| Success | Green | #16a34a |
| Warning | Yellow | #ca8a04 |
| Error | Red | #dc2626 |
| Star rating | Gold | #fbbf24 |

---

## Responsive Behavior

- On screens < 768px: Stack location checkboxes vertically
- On screens < 600px: Full-width search input, button below
- Reviews sidebar becomes top filter bar on mobile

---

## Loading States

1. **Search button** → Changes to "Searching..." and disabled
2. **Status bar** → Shows current action: "Searching RI...", "Taking screenshot..."
3. **Progress bar** → Fills based on states completed
4. **Results** → Cards appear one by one as they're found (if using streaming/websockets)

---

## Error States

1. **No keyword** → Alert: "Please enter a keyword"
2. **No locations** → Alert: "Please select at least one location"
3. **API error** → Status bar turns red with error message
4. **Screenshot failed** → Shows "✗ Failed" in red, doesn't break the flow
