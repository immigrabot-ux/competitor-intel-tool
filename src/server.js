// src/server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const adsRoutes = require('./routes/ads');
const reviewsRoutes = require('./routes/reviews');
const { checkChromeConnection } = require('./services/scraper');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

app.use('/api/ads', adsRoutes);
app.use('/api/reviews', reviewsRoutes);

// Serve screenshot images from output/screenshots folder
app.get('/api/screenshots/:filename', (req, res) => {
  const { filename } = req.params;

  // Sanitize filename to prevent path traversal
  const sanitizedFilename = path.basename(filename);
  const screenshotPath = path.join(process.cwd(), 'output', 'screenshots', sanitizedFilename);

  // Check if file exists
  if (!fs.existsSync(screenshotPath)) {
    return res.status(404).json({ error: 'Screenshot not found' });
  }

  // Determine content type based on extension
  const ext = path.extname(sanitizedFilename).toLowerCase();
  const contentType = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'application/octet-stream';

  res.setHeader('Content-Type', contentType);
  res.sendFile(screenshotPath);
});

// Serve Mapbox token to frontend
app.get('/api/config', (req, res) => {
  res.json({
    mapboxToken: process.env.MAPBOX_ACCESS_TOKEN || ''
  });
});

// Check Chrome browser connection status
app.get('/api/chrome-status', async (req, res) => {
  try {
    const status = await checkChromeConnection();
    res.json(status);
  } catch (error) {
    res.status(500).json({
      connected: false,
      error: error.message
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
