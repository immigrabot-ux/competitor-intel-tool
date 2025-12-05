// background.js - Service worker for Chrome extension
(function() {
  'use strict';

  // Store for accumulated ads across sessions
  let allCapturedAds = [];

  // Initialize extension
  chrome.runtime.onInstalled.addListener(() => {
    console.log('Competitor Ad Tracker extension installed');

    // Set default settings
    chrome.storage.local.get(['settings'], (result) => {
      if (!result.settings) {
        chrome.storage.local.set({
          settings: {
            serverUrl: 'http://localhost:3000',
            autoSync: false
          }
        });
      }
    });

    // Load previously captured ads
    chrome.storage.local.get(['allCapturedAds'], (result) => {
      if (result.allCapturedAds) {
        allCapturedAds = result.allCapturedAds;
      }
    });
  });

  // Listen for messages from content script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'ADS_EXTRACTED') {
      handleNewAds(message.ads, message.searchQuery, message.location, sender.tab?.id);
    }
    return true;
  });

  // Handle newly extracted ads
  async function handleNewAds(ads, searchQuery, location, tabId) {
    if (!ads || ads.length === 0) return;

    console.log(`[Background] Received ${ads.length} ads from tab ${tabId}`);

    // Add unique ID and timestamp to each ad
    const timestamp = new Date().toISOString();
    const processedAds = ads.map((ad, index) => ({
      ...ad,
      id: `${timestamp}-${index}`,
      tabId,
      extractedAt: timestamp
    }));

    // Store current session ads
    await chrome.storage.local.set({
      currentAds: processedAds,
      searchQuery,
      searchLocation: location,
      capturedAt: timestamp
    });

    // Add to accumulated ads (deduped by landing URL)
    const existingUrls = new Set(allCapturedAds.map(a => a.landingUrl));
    const newUniqueAds = processedAds.filter(ad => !existingUrls.has(ad.landingUrl));

    if (newUniqueAds.length > 0) {
      allCapturedAds = [...allCapturedAds, ...newUniqueAds];

      // Keep only last 500 ads to prevent storage bloat
      if (allCapturedAds.length > 500) {
        allCapturedAds = allCapturedAds.slice(-500);
      }

      await chrome.storage.local.set({ allCapturedAds });
    }

    // Update badge with ad count
    updateBadge(ads.length);

    // Auto-sync if enabled
    const { settings } = await chrome.storage.local.get(['settings']);
    if (settings?.autoSync && settings?.serverUrl) {
      syncToServer(processedAds, settings.serverUrl);
    }
  }

  // Update extension badge
  function updateBadge(count) {
    const text = count > 0 ? String(count) : '';
    const color = count > 0 ? '#667eea' : '#999';

    chrome.action.setBadgeText({ text });
    chrome.action.setBadgeBackgroundColor({ color });
  }

  // Sync ads to server
  async function syncToServer(ads, serverUrl) {
    try {
      const response = await fetch(`${serverUrl}/api/ads/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ads,
          source: 'chrome_extension_auto'
        })
      });

      if (response.ok) {
        console.log('[Background] Auto-sync successful');
      } else {
        console.error('[Background] Auto-sync failed:', response.status);
      }
    } catch (error) {
      console.error('[Background] Auto-sync error:', error.message);
    }
  }

  // Listen for tab updates to trigger re-extraction on navigation
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.url?.includes('google.com/search')) {
      // Clear badge when navigating to new search
      updateBadge(0);
    }
  });

  // Clear badge when popup closes (ads are viewed)
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name === 'popup') {
      port.onDisconnect.addListener(() => {
        // Optionally clear badge after viewing
        // updateBadge(0);
      });
    }
  });

})();
