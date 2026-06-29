const { spawn } = require('child_process');
const path = require('path');

const serverPath = path.join(__dirname, 'index.js');
console.log('[Test] Server file path:', serverPath);

let serverProcess;

function startServer() {
  return new Promise((resolve) => {
    console.log('[Test] Starting backend server process...');
    serverProcess = spawn('node', [serverPath], {
      env: { ...process.env, PORT: '3000' }
    });

    serverProcess.stdout.on('data', (data) => {
      const output = data.toString();
      console.log(`[Server]: ${output.trim()}`);
      if (output.includes('running on http://localhost:3000')) {
        resolve();
      }
    });

    serverProcess.stderr.on('data', (data) => {
      console.error(`[Server Error]: ${data.toString().trim()}`);
    });
  });
}

async function runTests() {
  try {
    // 1. Test Suggestions Endpoint
    console.log('\n--- Test 1: Testing /api/suggestions?q=Mont ---');
    const sugRes = await fetch('http://localhost:3000/api/suggestions?q=Mont');
    console.log(`Status: ${sugRes.status}`);
    const suggestions = await sugRes.json();
    console.log(`Suggestions returned:`, suggestions);
    if (suggestions.length > 0 && suggestions.some(s => s.name.includes('Mont Kiara'))) {
      console.log('SUCCESS: Autocomplete working correctly!');
    } else {
      console.log('FAILURE: Autocomplete returned invalid data.');
    }

    // 2. Test Scraping & Analytics Endpoint (will run Chrome headless)
    console.log('\n--- Test 2: Testing /api/scrape?target=mont-kiara ---');
    console.log('Scraping Mont Kiara listings (this runs headless Chrome, please wait)...');
    const startScrape = Date.now();
    const scrapeRes = await fetch('http://localhost:3000/api/scrape?target=mont-kiara');
    console.log(`Status: ${scrapeRes.status}`);
    const scrapeData = await scrapeRes.json();
    const duration = (Date.now() - startScrape) / 1000;
    console.log(`Scraping took ${duration.toFixed(2)} seconds.`);
    
    console.log(`Area: ${scrapeData.areaName}`);
    console.log(`Source: ${scrapeData.source}`);
    console.log(`Total Listings Scraped: ${scrapeData.listingsCount}`);
    console.log(`Summary details:`, scrapeData.summary);
    
    if (scrapeData.listingsCount > 0 && scrapeData.summary.length > 0) {
      console.log('SUCCESS: Scraper and statistics calculators working perfectly!');
    } else {
      console.log('FAILURE: Scraper failed to fetch/parse property listings.');
    }

    // 3. Test Caching (second request should be instant)
    console.log('\n--- Test 3: Testing Cache Speed for /api/scrape?target=mont-kiara ---');
    const startCache = Date.now();
    const cacheRes = await fetch('http://localhost:3000/api/scrape?target=mont-kiara');
    console.log(`Status: ${cacheRes.status}`);
    const cacheData = await cacheRes.json();
    const cacheDuration = (Date.now() - startCache);
    console.log(`Cache response took ${cacheDuration} ms.`);
    console.log(`Source verified: ${cacheData.source}`);
    if (cacheData.source === 'cache' && cacheDuration < 100) {
      console.log('SUCCESS: In-memory caching working (retrieved from cache instantly)!');
    } else {
      console.log('FAILURE: Cache not hit.');
    }

    // 4. Test Export to Excel Endpoint
    console.log('\n--- Test 4: Testing /api/export Excel Generation ---');
    const exportRes = await fetch('http://localhost:3000/api/export', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        areaName: scrapeData.areaName,
        summary: scrapeData.summary,
        listings: scrapeData.listings
      })
    });
    console.log(`Status: ${exportRes.status}`);
    console.log(`Content-Type: ${exportRes.headers.get('content-type')}`);
    console.log(`Content-Disposition: ${exportRes.headers.get('content-disposition')}`);
    
    if (exportRes.status === 200 && exportRes.headers.get('content-type').includes('spreadsheetml')) {
      console.log('SUCCESS: Excel spreadsheet generated and streamed successfully!');
    } else {
      console.log('FAILURE: Excel generation failed.');
    }

  } catch (error) {
    console.error('Test execution error:', error);
  } finally {
    if (serverProcess) {
      console.log('\nShutting down backend server...');
      serverProcess.kill();
    }
    console.log('E2E integration test complete.');
  }
}

async function run() {
  await startServer();
  await runTests();
}

run();
