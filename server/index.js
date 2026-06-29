const express = require('express');
const cors = require('cors');
const XLSX = require('xlsx');
const { scrapeLocationPage } = require('./scraper');
const { getSuggestions, nameToSlug } = require('./suggestions');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON body parser
app.use(cors());
app.use(express.json());

// In-memory Cache (Keys: speedhome URL, Value: { timestamp: Number, data: Array })
const cache = {};
const CACHE_DURATION_MS = 60 * 60 * 1000; // 1 hour cache

// Utility: Slugify name
function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/(^-|-$)/g, '');
}

// Utility: Calculate rental statistics
function calculateAnalytics(listings) {
  // Define segment helper
  const getSegment = (item) => {
    if (item.originalType === 'ROOM') {
      return 'Room';
    }
    const bedroom = item.bedrooms || 0;
    if (bedroom === 0) return 'Studio';
    if (bedroom === 1) return '1BR';
    if (bedroom === 2) return '2BR';
    if (bedroom === 3) return '3BR';
    return '4+BR';
  };

  // Group listings
  const groups = {};
  listings.forEach(item => {
    const segment = getSegment(item);
    if (!groups[segment]) {
      groups[segment] = [];
    }
    groups[segment].push(item);
  });

  const segmentsOrder = ['Studio', '1BR', '2BR', '3BR', '4+BR', 'Room'];
  const summary = [];

  segmentsOrder.forEach(seg => {
    const items = groups[seg] || [];
    if (items.length === 0) return;

    const prices = items.map(i => i.priceMonthly).filter(p => typeof p === 'number' && p > 0).sort((a, b) => a - b);
    const sizes = items.map(i => i.sizeSqft).filter(s => typeof s === 'number' && s > 0);

    const count = items.length;

    // Average Price
    const avgPrice = prices.reduce((a, b) => a + b, 0) / (prices.length || 1);

    // Median Price
    let medianPrice = 0;
    if (prices.length > 0) {
      const mid = Math.floor(prices.length / 2);
      medianPrice = prices.length % 2 !== 0 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
    }

    // Mode Price
    let modePrice = 0;
    if (prices.length > 0) {
      const freq = {};
      let maxFreq = 0;
      prices.forEach(p => {
        freq[p] = (freq[p] || 0) + 1;
        if (freq[p] > maxFreq) {
          maxFreq = freq[p];
        }
      });
      // Get all prices matching max frequency
      const modes = Object.keys(freq).filter(p => freq[p] === maxFreq).map(Number);
      // If all prices are unique, we return the median or average, otherwise the standard mode
      if (maxFreq === 1) {
        modePrice = medianPrice;
      } else {
        modePrice = modes[0]; // standard mode (first one)
      }
    }

    // Fair Price: Trim top 10% and bottom 10%, calculate average of remaining 80%
    let fairPrice = medianPrice;
    if (prices.length >= 5) {
      const trimCount = Math.max(1, Math.floor(prices.length * 0.1));
      const trimmedPrices = prices.slice(trimCount, prices.length - trimCount);
      fairPrice = trimmedPrices.reduce((a, b) => a + b, 0) / (trimmedPrices.length || 1);
    } else if (prices.length > 0) {
      // If too few items, average them directly
      fairPrice = avgPrice;
    }

    // Average Size
    const avgSize = sizes.length > 0 ? (sizes.reduce((a, b) => a + b, 0) / sizes.length) : null;

    summary.push({
      segment: seg,
      count,
      averagePrice: Math.round(avgPrice),
      medianPrice: Math.round(medianPrice),
      modePrice: Math.round(modePrice),
      fairPrice: Math.round(fairPrice),
      averageSizeSqft: avgSize ? Math.round(avgSize) : null
    });
  });

  return summary;
}

// 1. Scraping & Analytics Endpoint
app.get('/api/scrape', async (req, res) => {
  const target = req.query.target;
  if (!target) {
    return res.status(400).json({ error: 'Missing target query parameter' });
  }

  // Resolve target to target URL
  let targetUrl = '';
  let areaName = '';

  if (target.startsWith('http://') || target.startsWith('https://')) {
    // It's a full URL
    try {
      const parsedUrl = new URL(target);
      if (!parsedUrl.hostname.includes('speedhome.com')) {
        return res.status(400).json({ error: 'Target URL must be a speedhome.com address' });
      }
      targetUrl = target;
      
      // Extract area name from URL path
      const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
      const lastPart = pathParts[pathParts.length - 1] || 'property';
      areaName = lastPart.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    } catch (e) {
      return res.status(400).json({ error: 'Invalid URL format' });
    }
  } else {
    // It's an area/apartment name or slug
    const slug = nameToSlug(target);
    targetUrl = `https://speedhome.com/rent/${slug}`;
    areaName = target.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  console.log(`[Server] Request received for area: ${areaName} | URL: ${targetUrl}`);

  // Cache Check
  const now = Date.now();
  if (cache[targetUrl] && (now - cache[targetUrl].timestamp < CACHE_DURATION_MS)) {
    console.log('[Server] Returning cached results');
    const cachedData = cache[targetUrl].data;
    const summary = calculateAnalytics(cachedData);
    return res.json({
      areaName,
      url: targetUrl,
      source: 'cache',
      listingsCount: cachedData.length,
      summary,
      listings: cachedData
    });
  }

  try {
    const rawListings = await scrapeLocationPage(targetUrl);
    
    // Format raw listings for clean client consumption
    const formattedListings = rawListings.map(item => {
      const isRoom = item.type === 'ROOM' || item.roomType !== null;
      let roomTypeLabel = 'Whole Unit';
      if (isRoom) {
        roomTypeLabel = item.roomType ? `${item.roomType.charAt(0).toUpperCase() + item.roomType.slice(1).toLowerCase()} Room` : 'Room';
      } else {
        roomTypeLabel = item.bedroom ? `${item.bedroom} Bedroom` : 'Studio';
      }

      let furnishingLabel = 'Unfurnished';
      if (item.furnishType === 'FULL') furnishingLabel = 'Fully Furnished';
      else if (item.furnishType === 'PARTIAL') furnishingLabel = 'Partially Furnished';

      const slug = item.slug || `${slugify(item.name || 'property')}-${item.ref || item.id}`;

      return {
        id: item.id,
        ref: item.ref,
        title: item.name || 'Property Rental',
        location: item.address || 'Malaysia',
        roomType: roomTypeLabel,
        bedrooms: item.bedroom || 0,
        bathrooms: item.bathroom || 0,
        priceMonthly: item.price || 0,
        priceYearly: (item.price || 0) * 12,
        sizeSqft: item.sqft || 0,
        furnishing: furnishingLabel,
        link: `https://speedhome.com/ads/${slug}`,
        originalType: item.type
      };
    });

    // Save in Cache
    cache[targetUrl] = {
      timestamp: now,
      data: formattedListings
    };

    const summary = calculateAnalytics(formattedListings);

    return res.json({
      areaName,
      url: targetUrl,
      source: 'live',
      listingsCount: formattedListings.length,
      summary,
      listings: formattedListings
    });
  } catch (err) {
    console.error('[Server] Scraping process failed:', err.message);
    return res.status(500).json({ error: err.message || 'Failed to gather property data' });
  }
});

// 2. Suggestions Endpoint
app.get('/api/suggestions', (req, res) => {
  const query = req.query.q;
  if (!query) {
    return res.json([]);
  }
  const matches = getSuggestions(query);
  return res.json(matches);
});

// 3. Export Excel File Endpoint
app.post('/api/export', (req, res) => {
  const { areaName, summary, listings } = req.body;
  if (!listings || !summary) {
    return res.status(400).json({ error: 'Missing export data (listings and summary required)' });
  }

  const cleanAreaName = slugify(areaName || 'Malaysia').replace(/-/g, '_');
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `SPEEDHOME_${cleanAreaName}_${dateStr}.xlsx`;

  try {
    // Create new Workbook
    const wb = XLSX.utils.book_new();

    // 1. Prepare Summary Sheet Data
    const summarySheetData = summary.map(row => ({
      'Unit Type Segment': row.segment,
      'Total Listings': row.count,
      'Avg Price (RM)': row.averagePrice,
      'Median Price (RM)': row.medianPrice,
      'Mode Price (RM)': row.modePrice,
      'Fair Price (RM)': row.fairPrice,
      'Avg Size (sqft)': row.averageSizeSqft || 'N/A'
    }));

    const wsSummary = XLSX.utils.json_to_sheet(summarySheetData);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Price Summary');

    // 2. Prepare Listings Sheet Data
    const listingsSheetData = listings.map(row => ({
      'Listing Title': row.title,
      'Location / Address': row.location,
      'Room Type / Bedrooms': row.roomType,
      'Monthly Rent (RM)': row.priceMonthly,
      'Annual Rent (RM)': row.priceYearly,
      'Size (sqft)': row.sizeSqft || 'N/A',
      'Furnishing Status': row.furnishing,
      'Direct Speedhome Link': row.link
    }));

    const wsListings = XLSX.utils.json_to_sheet(listingsSheetData);
    XLSX.utils.book_append_sheet(wb, wsListings, 'Unit Listings');

    // Generate buffer
    const wopts = { bookType: 'xlsx', bookSST: false, type: 'buffer' };
    const buffer = XLSX.write(wb, wopts);

    // Send binary response
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error('[Server] Export error:', err);
    res.status(500).json({ error: 'Failed to generate Excel file' });
  }
});

// Start Server
app.listen(PORT, () => {
  console.log(`[Server] Property Price Intelligence Backend running on http://localhost:${PORT}`);
});
