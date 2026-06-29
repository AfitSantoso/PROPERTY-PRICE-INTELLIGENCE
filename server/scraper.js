const { execFile } = require('child_process');
const path = require('path');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function scrapeLocationPage(url) {
  console.log(`[Scraper] Starting scrape for: ${url}`);
  return new Promise((resolve, reject) => {
    const args = [
      '--headless',
      '--disable-gpu',
      '--dump-dom',
      '--no-sandbox',
      '--window-size=1280,1024',
      '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      url
    ];

    execFile(CHROME_PATH, args, { maxBuffer: 1024 * 1024 * 15 }, (error, stdout, stderr) => {
      if (error) {
        console.error(`[Scraper] Chrome execution error:`, error);
        return reject(new Error(`Failed to execute Chrome scraper: ${error.message}`));
      }

      if (!stdout || stdout.length === 0) {
        return reject(new Error('Scraper returned empty HTML content'));
      }

      // Check for Cloudflare block page
      if (stdout.includes('challenges.cloudflare.com') || stdout.includes('Just a moment...')) {
        return reject(new Error('Scraper was blocked by Cloudflare verification (403 Equivalent)'));
      }

      // Locate __NEXT_DATA__ script block
      const scriptTagStart = '<script id="__NEXT_DATA__" type="application/json"';
      const startIndex = stdout.indexOf(scriptTagStart);
      if (startIndex === -1) {
        return reject(new Error('Unable to find __NEXT_DATA__ tag in the page source. Page might be invalid or block page encountered.'));
      }

      const contentStartIndex = stdout.indexOf('>', startIndex) + 1;
      const endIndex = stdout.indexOf('</script>', contentStartIndex);
      if (endIndex === -1) {
        return reject(new Error('Unable to find closing </script> tag for __NEXT_DATA__'));
      }

      const jsonText = stdout.slice(contentStartIndex, endIndex);
      try {
        const parsed = JSON.parse(jsonText);
        
        // Extract pageProps depending on homepage or location page structures
        const pageProps = parsed.props ? parsed.props.pageProps : null;
        if (!pageProps) {
          return reject(new Error('Invalid NEXT_DATA format: missing pageProps'));
        }

        // Listings are usually stored in pageProps.propertyList.content
        const propertyList = pageProps.propertyList;
        if (!propertyList || !propertyList.content) {
          // Check if it's ssrProperties (for homepage or other lists)
          if (pageProps.ssrProperties && pageProps.ssrProperties.content) {
            return resolve(pageProps.ssrProperties.content);
          }
          // No properties found
          return resolve([]);
        }

        resolve(propertyList.content);
      } catch (err) {
        console.error('[Scraper] JSON parsing error:', err);
        reject(new Error(`Failed to parse page data: ${err.message}`));
      }
    });
  });
}

module.exports = {
  scrapeLocationPage
};
