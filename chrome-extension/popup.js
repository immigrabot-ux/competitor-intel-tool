// popup.js - Handle popup UI interactions
(function() {
  'use strict';

  let currentAds = [];
  let settings = {
    serverUrl: 'http://localhost:3000',
    autoSync: false
  };

  // DOM Elements
  const searchQueryEl = document.getElementById('searchQuery');
  const searchLocationEl = document.getElementById('searchLocation');
  const statusEl = document.getElementById('status');
  const adsContainerEl = document.getElementById('adsContainer');
  const emptyStateEl = document.getElementById('emptyState');
  const adsListEl = document.getElementById('adsList');
  const exportExcelBtn = document.getElementById('exportExcelBtn');
  const sendToServerBtn = document.getElementById('sendToServerBtn');
  const refreshBtn = document.getElementById('refreshBtn');
  const serverUrlInput = document.getElementById('serverUrl');
  const autoSyncCheckbox = document.getElementById('autoSync');
  const adCountEl = document.getElementById('adCount');
  const lastUpdatedEl = document.getElementById('lastUpdated');

  // Initialize popup
  async function init() {
    await loadSettings();
    await loadAdsFromStorage();
    setupEventListeners();
  }

  // Load saved settings
  async function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['settings'], (result) => {
        if (result.settings) {
          settings = { ...settings, ...result.settings };
          serverUrlInput.value = settings.serverUrl;
          autoSyncCheckbox.checked = settings.autoSync;
        }
        resolve();
      });
    });
  }

  // Save settings
  function saveSettings() {
    settings.serverUrl = serverUrlInput.value;
    settings.autoSync = autoSyncCheckbox.checked;
    chrome.storage.local.set({ settings });
  }

  // Load ads from storage
  async function loadAdsFromStorage() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['currentAds', 'searchQuery', 'searchLocation', 'capturedAt'], (result) => {
        if (result.currentAds && result.currentAds.length > 0) {
          currentAds = result.currentAds;
          searchQueryEl.textContent = result.searchQuery || '-';
          searchLocationEl.textContent = result.searchLocation || '-';
          renderAds(currentAds);
          updateStatus(`Found ${currentAds.length} PPC ads`, 'success');
          updateFooter(currentAds.length, result.capturedAt);
        } else {
          // Try to get fresh ads from the active tab
          refreshAds();
        }
        resolve();
      });
    });
  }

  // Refresh ads from active tab
  async function refreshAds() {
    updateStatus('Scanning for ads...', '');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (!tab || !tab.url?.includes('google.com/search')) {
        updateStatus('Not on a Google search page', 'error');
        showEmptyState();
        return;
      }

      // Send message to content script
      chrome.tabs.sendMessage(tab.id, { type: 'GET_ADS' }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('Error:', chrome.runtime.lastError);
          updateStatus('Could not connect to page. Try refreshing.', 'error');
          showEmptyState();
          return;
        }

        if (response && response.ads) {
          currentAds = response.ads;
          searchQueryEl.textContent = response.query || '-';
          searchLocationEl.textContent = response.location || '-';

          if (currentAds.length > 0) {
            renderAds(currentAds);
            updateStatus(`Found ${currentAds.length} PPC ads`, 'success');
            updateFooter(currentAds.length, new Date().toISOString());

            // Auto-sync if enabled
            if (settings.autoSync) {
              sendToServer();
            }
          } else {
            updateStatus('No PPC ads found on this page', '');
            showEmptyState();
          }
        } else {
          updateStatus('No ads data received', 'error');
          showEmptyState();
        }
      });
    } catch (error) {
      console.error('Refresh error:', error);
      updateStatus('Error scanning page', 'error');
    }
  }

  // Render ads list
  function renderAds(ads) {
    emptyStateEl.style.display = 'none';
    adsListEl.style.display = 'block';
    adsListEl.innerHTML = '';

    ads.forEach((ad, index) => {
      const adCard = document.createElement('div');
      adCard.className = 'ad-card';

      let sitelinksHtml = '';
      if (ad.sitelinks && ad.sitelinks.length > 0) {
        sitelinksHtml = `
          <div class="ad-sitelinks">
            ${ad.sitelinks.map(sl => `<span class="sitelink">${escapeHtml(sl.title)}</span>`).join('')}
          </div>
        `;
      }

      let metaHtml = '';
      if (ad.phone || ad.businessInfo) {
        metaHtml = `
          <div class="ad-meta">
            ${ad.phone ? `<span>Tel: ${escapeHtml(ad.phone)}</span>` : ''}
            ${ad.businessInfo ? `<span>${escapeHtml(ad.businessInfo)}</span>` : ''}
          </div>
        `;
      }

      adCard.innerHTML = `
        <div class="ad-header">
          <span class="ad-position">${ad.position}</span>
          <span class="ad-headline">${escapeHtml(ad.headline || 'No headline')}</span>
        </div>
        <div class="ad-url">${escapeHtml(ad.displayUrl || ad.landingUrl || 'No URL')}</div>
        <div class="ad-description">${escapeHtml(ad.description || 'No description')}</div>
        ${sitelinksHtml}
        ${metaHtml}
      `;

      adsListEl.appendChild(adCard);
    });

    // Enable buttons
    exportExcelBtn.disabled = false;
    sendToServerBtn.disabled = false;
  }

  // Show empty state
  function showEmptyState() {
    emptyStateEl.style.display = 'flex';
    adsListEl.style.display = 'none';
    exportExcelBtn.disabled = true;
    sendToServerBtn.disabled = true;
    updateFooter(0, null);
  }

  // Update status bar
  function updateStatus(message, type) {
    statusEl.textContent = message;
    statusEl.className = 'status' + (type ? ` ${type}` : '');
  }

  // Update footer
  function updateFooter(count, capturedAt) {
    adCountEl.textContent = `${count} ad${count !== 1 ? 's' : ''} captured`;
    if (capturedAt) {
      const date = new Date(capturedAt);
      lastUpdatedEl.textContent = date.toLocaleTimeString();
    } else {
      lastUpdatedEl.textContent = '-';
    }
  }

  // Export to Excel (CSV format that Excel can open)
  function exportToExcel() {
    if (currentAds.length === 0) return;

    // Create CSV content
    const headers = [
      'Position',
      'Headline',
      'Description',
      'Display URL',
      'Landing URL',
      'Sitelinks',
      'Phone',
      'Business Info',
      'Search Query',
      'Location',
      'Captured At'
    ];

    const rows = currentAds.map(ad => [
      ad.position,
      ad.headline || '',
      ad.description || '',
      ad.displayUrl || '',
      ad.landingUrl || '',
      (ad.sitelinks || []).map(s => s.title).join('; '),
      ad.phone || '',
      ad.businessInfo || '',
      ad.searchQuery || '',
      ad.location || '',
      ad.capturedAt || ''
    ]);

    // Convert to CSV
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    // Create blob and download
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const searchTerm = currentAds[0]?.searchQuery || 'ads';
    const filename = `competitor-ads_${searchTerm.replace(/[^a-z0-9]/gi, '-')}_${new Date().toISOString().split('T')[0]}.csv`;

    chrome.downloads.download({
      url: url,
      filename: filename,
      saveAs: true
    }, () => {
      updateStatus('Exported to Excel successfully!', 'success');
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  // Send to server
  async function sendToServer() {
    if (currentAds.length === 0) return;

    updateStatus('Syncing to server...', '');
    sendToServerBtn.disabled = true;

    try {
      const response = await fetch(`${settings.serverUrl}/api/ads/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ads: currentAds,
          source: 'chrome_extension'
        })
      });

      if (response.ok) {
        const result = await response.json();
        updateStatus(`Synced ${result.imported || currentAds.length} ads to server`, 'success');
      } else {
        throw new Error(`Server responded with ${response.status}`);
      }
    } catch (error) {
      console.error('Sync error:', error);
      updateStatus(`Sync failed: ${error.message}`, 'error');
    } finally {
      sendToServerBtn.disabled = false;
    }
  }

  // Escape HTML to prevent XSS
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // Setup event listeners
  function setupEventListeners() {
    refreshBtn.addEventListener('click', refreshAds);
    exportExcelBtn.addEventListener('click', exportToExcel);
    sendToServerBtn.addEventListener('click', sendToServer);

    serverUrlInput.addEventListener('change', saveSettings);
    autoSyncCheckbox.addEventListener('change', saveSettings);

    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'ADS_UPDATED') {
        currentAds = message.ads;
        renderAds(currentAds);
        updateStatus(`Found ${currentAds.length} PPC ads`, 'success');
      }
    });
  }

  // Initialize on DOM ready
  document.addEventListener('DOMContentLoaded', init);
})();
