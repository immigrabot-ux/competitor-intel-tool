// src/services/screenshot.js
const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');
const os = require('os');

let browser = null;
let browserLaunchAttempts = 0;
const MAX_LAUNCH_ATTEMPTS = 3;

// Create a unique user data directory for Puppeteer
const PUPPETEER_USER_DATA = path.join(os.tmpdir(), 'puppeteer-competitor-intel');

async function initBrowser() {
  // If browser exists and is connected, reuse it
  if (browser && browser.isConnected()) {
    return browser;
  }

  // Clean up existing browser if disconnected
  if (browser) {
    try {
      await browser.close();
    } catch (e) {
      // Ignore close errors
    }
    browser = null;
  }

  // Ensure user data directory exists
  if (!fs.existsSync(PUPPETEER_USER_DATA)) {
    fs.mkdirSync(PUPPETEER_USER_DATA, { recursive: true });
  }

  // Find Chrome executable
  const chromeExecutables = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium'
  ];

  let executablePath = null;
  for (const chromePath of chromeExecutables) {
    try {
      if (fs.existsSync(chromePath)) {
        executablePath = chromePath;
        break;
      }
    } catch (e) {}
  }

  const launchOptions = {
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--disable-extensions',
      '--disable-default-apps',
      '--disable-sync',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-features=TranslateUI',
      '--single-process',
      `--user-data-dir=${PUPPETEER_USER_DATA}`
    ],
    timeout: 60000,
    protocolTimeout: 60000
  };

  // Use system Chrome if available
  if (executablePath) {
    launchOptions.executablePath = executablePath;
    console.log(`Using Chrome at: ${executablePath}`);
  } else {
    console.log('Using bundled Chromium');
  }

  try {
    browser = await puppeteer.launch(launchOptions);
    browserLaunchAttempts = 0;
    console.log('Browser launched successfully');
    return browser;
  } catch (error) {
    browserLaunchAttempts++;
    console.error(`Browser launch failed (attempt ${browserLaunchAttempts}):`, error.message);

    // Try cleaning up user data dir and retry
    if (browserLaunchAttempts < MAX_LAUNCH_ATTEMPTS) {
      try {
        fs.rmSync(PUPPETEER_USER_DATA, { recursive: true, force: true });
        fs.mkdirSync(PUPPETEER_USER_DATA, { recursive: true });
      } catch (e) {}

      // Wait before retry
      await new Promise(resolve => setTimeout(resolve, 2000));
      return initBrowser();
    }

    throw error;
  }
}

async function takeScreenshot(url, filename) {
  let page = null;

  try {
    // Skip Google tracking URLs - they redirect and often fail
    if (url.includes('google.com/aclk') || url.includes('googleadservices.com')) {
      console.log(`Skipping Google tracking URL: ${url.substring(0, 50)}...`);
      return null;
    }

    // Skip empty or invalid URLs
    if (!url || url === '' || url === 'undefined' || url === 'null') {
      console.log('Skipping invalid URL');
      return null;
    }

    // Ensure URL has protocol
    let targetUrl = url;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      targetUrl = 'https://' + url;
    }

    const browserInstance = await initBrowser();
    page = await browserInstance.newPage();

    // Set a realistic user agent
    await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    // Set viewport to desktop size
    await page.setViewport({ width: 1440, height: 900 });

    // Block unnecessary resources to speed up loading
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const resourceType = request.resourceType();
      // Block fonts and some media to speed up loading
      if (['font', 'media'].includes(resourceType)) {
        request.abort();
      } else {
        request.continue();
      }
    });

    console.log(`Navigating to: ${targetUrl}`);

    // Navigate with timeout
    await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 25000
    });

    // Wait for page to settle
    await new Promise(resolve => setTimeout(resolve, 1500));

    // Ensure screenshot folder exists
    const screenshotFolder = process.env.SCREENSHOT_FOLDER || './screenshots';
    if (!fs.existsSync(screenshotFolder)) {
      fs.mkdirSync(screenshotFolder, { recursive: true });
    }

    const filepath = path.join(screenshotFolder, filename);

    // Take screenshot (viewport only, not full page - faster and more reliable)
    await page.screenshot({
      path: filepath,
      fullPage: false,
      type: 'png'
    });

    console.log(`Screenshot saved: ${filename}`);
    return filename;

  } catch (error) {
    console.error(`Screenshot failed for ${url}:`, error.message);

    // If browser connection was lost, reset it
    if (error.message.includes('socket') || error.message.includes('Protocol error') || error.message.includes('Target closed')) {
      browser = null;
    }

    return null;
  } finally {
    if (page) {
      try {
        await page.close();
      } catch (e) {
        // Ignore close errors
      }
    }
  }
}

function generateFilename(keyword, position, domain) {
  const date = new Date().toISOString().split('T')[0];
  const keywordSlug = keyword.toLowerCase().replace(/[^a-z0-9]+/g, '-').substring(0, 30);

  // Clean up domain - extract just the domain name
  let domainSlug = '';
  if (domain) {
    domainSlug = domain
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .substring(0, 30);
  } else {
    domainSlug = 'unknown';
  }

  return `${date}_${keywordSlug}_${position}_${domainSlug}.png`;
}

async function closeBrowser() {
  if (browser) {
    try {
      await browser.close();
    } catch (e) {
      // Ignore close errors
    }
    browser = null;
  }
}

module.exports = { takeScreenshot, generateFilename, closeBrowser };
