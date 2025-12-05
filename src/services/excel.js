// src/services/excel.js
const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

const HEADERS = [
  'Date', 'Time', 'Keyword', 'Location', 'Position', 'Ad Location',
  'Company', 'Headline', 'Description', 'Display URL', 'Landing URL',
  'Location Extension', 'Hours', 'CTA Button', 'Phone',
  'Sitelink 1 Title', 'Sitelink 1 Desc', 'Sitelink 1 URL',
  'Sitelink 2 Title', 'Sitelink 2 Desc', 'Sitelink 2 URL',
  'Sitelink 3 Title', 'Sitelink 3 Desc', 'Sitelink 3 URL',
  'Sitelink 4 Title', 'Sitelink 4 Desc', 'Sitelink 4 URL',
  'Ad Screenshot', 'Landing Screenshot'
];

// Column indices (0-based)
const AD_SCREENSHOT_COL = 26;  // Column AA (27th column, 0-indexed = 26)
const LANDING_SCREENSHOT_COL = 27;  // Column AB

// Get screenshot directory
function getScreenshotDir() {
  return process.env.SCREENSHOT_OUTPUT_PATH || path.join(process.cwd(), 'output', 'screenshots');
}

async function appendToExcel(data) {
  const filepath = process.env.EXCEL_OUTPUT_PATH;

  let workbook;
  let worksheet;
  let startRow;

  // Check if file exists
  if (fs.existsSync(filepath)) {
    workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filepath);
    worksheet = workbook.getWorksheet('Competitor Ads');
    startRow = worksheet.rowCount + 1;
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
    worksheet.getRow(1).height = 20;

    startRow = 2;
  }

  const screenshotDir = getScreenshotDir();

  // Add data rows with embedded images
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const now = new Date();
    const rowIndex = startRow + i;

    const sitelinks = row.sitelinks || [];
    const rowData = [
      now.toLocaleDateString(),
      now.toLocaleTimeString(),
      row.keyword,
      row.location,
      row.position,
      row.adLocation || '',
      row.company,
      row.headline,
      row.description,
      row.displayUrl,
      row.landingUrl,
      row.locationExtension || '',
      row.hours || '',
      row.ctaButton || '',
      row.phone || '',
      sitelinks[0]?.title || '',
      sitelinks[0]?.description || '',
      sitelinks[0]?.url || '',
      sitelinks[1]?.title || '',
      sitelinks[1]?.description || '',
      sitelinks[1]?.url || '',
      sitelinks[2]?.title || '',
      sitelinks[2]?.description || '',
      sitelinks[2]?.url || '',
      sitelinks[3]?.title || '',
      sitelinks[3]?.description || '',
      sitelinks[3]?.url || '',
      '', // Placeholder for ad screenshot (will be image)
      ''  // Placeholder for landing screenshot (will be image)
    ];

    worksheet.addRow(rowData);

    // Set row height to accommodate images (approximately 150px = 112.5 points)
    worksheet.getRow(rowIndex).height = 115;

    // Embed Ad Screenshot
    if (row.adScreenshot) {
      const adScreenshotPath = path.join(screenshotDir, row.adScreenshot);
      if (fs.existsSync(adScreenshotPath)) {
        try {
          const imageId = workbook.addImage({
            filename: adScreenshotPath,
            extension: 'png',
          });

          worksheet.addImage(imageId, {
            tl: { col: AD_SCREENSHOT_COL, row: rowIndex - 1 },
            ext: { width: 200, height: 150 }
          });
          console.log(`Embedded ad screenshot: ${row.adScreenshot}`);
        } catch (imgErr) {
          console.error(`Failed to embed ad screenshot ${row.adScreenshot}:`, imgErr.message);
          // Fall back to just storing filename
          worksheet.getCell(rowIndex, AD_SCREENSHOT_COL + 1).value = row.adScreenshot;
        }
      } else {
        // File doesn't exist, just store the filename
        worksheet.getCell(rowIndex, AD_SCREENSHOT_COL + 1).value = row.adScreenshot;
      }
    }

    // Embed Landing Screenshot
    if (row.landingScreenshot) {
      const landingScreenshotPath = path.join(screenshotDir, row.landingScreenshot);
      if (fs.existsSync(landingScreenshotPath)) {
        try {
          const imageId = workbook.addImage({
            filename: landingScreenshotPath,
            extension: 'png',
          });

          worksheet.addImage(imageId, {
            tl: { col: LANDING_SCREENSHOT_COL, row: rowIndex - 1 },
            ext: { width: 200, height: 150 }
          });
          console.log(`Embedded landing screenshot: ${row.landingScreenshot}`);
        } catch (imgErr) {
          console.error(`Failed to embed landing screenshot ${row.landingScreenshot}:`, imgErr.message);
          // Fall back to just storing filename
          worksheet.getCell(rowIndex, LANDING_SCREENSHOT_COL + 1).value = row.landingScreenshot;
        }
      } else {
        // File doesn't exist, just store the filename
        worksheet.getCell(rowIndex, LANDING_SCREENSHOT_COL + 1).value = row.landingScreenshot;
      }
    }
  }

  // Set column widths
  worksheet.columns.forEach((column, index) => {
    if (index === AD_SCREENSHOT_COL || index === LANDING_SCREENSHOT_COL) {
      column.width = 30; // Wider columns for screenshots
    } else {
      column.width = 25;
    }
  });

  // Save
  await workbook.xlsx.writeFile(filepath);
  console.log(`Excel saved to: ${filepath}`);

  return filepath;
}

// Create a new spreadsheet for a specific keyword search
async function createKeywordSpreadsheet(keyword, location, data) {
  const outputDir = path.dirname(process.env.EXCEL_OUTPUT_PATH || './output/CompetitorAds.xlsx');

  // Create filename from keyword and timestamp
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const sanitizedKeyword = keyword.replace(/[^a-zA-Z0-9\s]/g, '').replace(/\s+/g, '_').substring(0, 30);
  const sanitizedLocation = (location || 'unknown').replace(/[^a-zA-Z0-9\s]/g, '').replace(/\s+/g, '_').substring(0, 20);
  const filename = `${sanitizedKeyword}_${sanitizedLocation}_${timestamp}.xlsx`;
  const filepath = path.join(outputDir, filename);

  // Ensure output directory exists
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Competitor Ads');

  // Add headers
  worksheet.addRow(HEADERS);

  // Style headers
  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' }
  };
  worksheet.getRow(1).height = 20;

  const screenshotDir = getScreenshotDir();
  const startRow = 2;

  // Add data rows with embedded images
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const now = new Date();
    const rowIndex = startRow + i;

    const sitelinks = row.sitelinks || [];
    const rowData = [
      now.toLocaleDateString(),
      now.toLocaleTimeString(),
      row.keyword,
      row.location,
      row.position,
      row.adLocation || '',
      row.company,
      row.headline,
      row.description,
      row.displayUrl,
      row.landingUrl,
      row.locationExtension || '',
      row.hours || '',
      row.ctaButton || '',
      row.phone || '',
      sitelinks[0]?.title || '',
      sitelinks[0]?.description || '',
      sitelinks[0]?.url || '',
      sitelinks[1]?.title || '',
      sitelinks[1]?.description || '',
      sitelinks[1]?.url || '',
      sitelinks[2]?.title || '',
      sitelinks[2]?.description || '',
      sitelinks[2]?.url || '',
      sitelinks[3]?.title || '',
      sitelinks[3]?.description || '',
      sitelinks[3]?.url || '',
      '', // Placeholder for ad screenshot
      ''  // Placeholder for landing screenshot
    ];

    worksheet.addRow(rowData);

    // Set row height to accommodate images
    worksheet.getRow(rowIndex).height = 115;

    // Embed Ad Screenshot
    if (row.adScreenshot) {
      const adScreenshotPath = path.join(screenshotDir, row.adScreenshot);
      if (fs.existsSync(adScreenshotPath)) {
        try {
          const imageId = workbook.addImage({
            filename: adScreenshotPath,
            extension: 'png',
          });
          worksheet.addImage(imageId, {
            tl: { col: AD_SCREENSHOT_COL, row: rowIndex - 1 },
            ext: { width: 200, height: 150 }
          });
        } catch (imgErr) {
          worksheet.getCell(rowIndex, AD_SCREENSHOT_COL + 1).value = row.adScreenshot;
        }
      }
    }

    // Embed Landing Screenshot
    if (row.landingScreenshot) {
      const landingScreenshotPath = path.join(screenshotDir, row.landingScreenshot);
      if (fs.existsSync(landingScreenshotPath)) {
        try {
          const imageId = workbook.addImage({
            filename: landingScreenshotPath,
            extension: 'png',
          });
          worksheet.addImage(imageId, {
            tl: { col: LANDING_SCREENSHOT_COL, row: rowIndex - 1 },
            ext: { width: 200, height: 150 }
          });
        } catch (imgErr) {
          worksheet.getCell(rowIndex, LANDING_SCREENSHOT_COL + 1).value = row.landingScreenshot;
        }
      }
    }
  }

  // Set column widths
  worksheet.columns.forEach((column, index) => {
    if (index === AD_SCREENSHOT_COL || index === LANDING_SCREENSHOT_COL) {
      column.width = 30;
    } else {
      column.width = 25;
    }
  });

  // Save
  await workbook.xlsx.writeFile(filepath);
  console.log(`Keyword spreadsheet saved to: ${filepath}`);

  return filepath;
}

module.exports = { appendToExcel, createKeywordSpreadsheet };
