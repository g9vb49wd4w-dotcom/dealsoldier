const express = require('express');
const fetch = require('node-fetch');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Target API - uses their public search API
async function checkTarget(keyword) {
  try {
    const url = `https://api.target.com/products/v3/target_search?key=ff457966e64d5e877fdbad070f276d18ecec4a01&channel=WEB&count=24&keyword=${encodeURIComponent(keyword)}&offset=0&default_purchasability_filter=true`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15',
        'Accept': 'application/json',
        'Origin': 'https://www.target.com',
        'Referer': 'https://www.target.com/'
      }
    });
    const data = await res.json();
    const items = data?.products || data?.data?.search?.products || [];
    return items.slice(0, 15).map(p => ({
      title: p.item?.product_description?.title || p.title || 'Target Item',
      price: p.price?.current_retail ? '$' + p.price.current_retail : null,
      inStock: p.availability_status === 'IN_STOCK' || p.availability === 'IN_STOCK',
      url: p.item?.enrichment?.buy_url ? 'https://www.target.com' + p.item.enrichment.buy_url : 'https://www.target.com/s?searchTerm=' + encodeURIComponent(keyword),
      store: 'Target',
      age: 'Live'
    }));
  } catch(e) {
    console.log('Target error:', e.message);
    return [];
  }
}

// Walmart - uses their search page JSON data
async function checkWalmart(keyword) {
  try {
    const url = `https://www.walmart.com/search?q=${encodeURIComponent(keyword)}&affinityOverride=default`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br'
      }
    });
    const html = await res.text();
    // Extract JSON data embedded in Walmart page
    const match = html.match(/__NEXT_DATA__\s*=\s*({.*?})\s*<\/script>/s);
    if (match) {
      const json = JSON.parse(match[1]);
      const items = json?.props?.pageProps?.initialData?.searchResult?.itemStacks?.[0]?.items || [];
      return items.slice(0, 15).map(item => ({
        title: item.name || 'Walmart Item',
        price: item.price ? '$' + item.price : null,
        inStock: item.availabilityStatusV2?.display === 'In stock' || true,
        url: item.canonicalUrl ? 'https://www.walmart.com' + item.canonicalUrl : 'https://www.walmart.com/search?q=' + encodeURIComponent(keyword),
        store: 'Walmart',
        age: 'Live'
      }));
    }
    return [];
  } catch(e) {
    console.log('Walmart error:', e.message);
    return [];
  }
}

// Best Buy
async function checkBestBuy(keyword) {
  try {
    const url = `https://www.bestbuy.com/site/searchpage.jsp?st=${encodeURIComponent(keyword)}&format=json`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15',
        'Accept': 'application/json, text/plain, */*'
      }
    });
    const text = await res.text();
    const match = text.match(/"sku":"([^"]+)","name":"([^"]+)","salePrice":(\d+\.?\d*),"inStoreAvailability":(true|false)/g) || [];
    return match.slice(0, 10).map(m => {
      const parts = m.match(/"sku":"([^"]+)","name":"([^"]+)","salePrice":(\d+\.?\d*),"inStoreAvailability":(true|false)/);
      return {
        title: parts?.[2] || 'Best Buy Item',
        price: parts?.[3] ? '$' + parts[3] : null,
        inStock: parts?.[4] === 'true',
        url: `https://www.bestbuy.com/site/searchpage.jsp?st=${encodeURIComponent(keyword)}`,
        store: 'Best Buy',
        age: 'Live'
      };
    });
  } catch(e) {
    console.log('BestBuy error:', e.message);
    return [];
  }
}

// Slickdeals RSS
async function getSlickdeals(keyword) {
  try {
    const url = `https://slickdeals.net/newsearch.php?mode=frontpage&searcharea=deals&searchin=first&rss=1&q=${encodeURIComponent(keyword)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.slice(0, 10).map(item => {
      const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] || item.match(/<title>(.*?)<\/title>/)?.[1] || 'Deal';
      const link = item.match(/<link>(.*?)<\/link>/)?.[1] || '#';
      const price = title.match(/\$[\d,]+\.?\d*/)?.[0] || null;
      const discount = title.match(/(\d+)%\s*off/i)?.[1];
      return { title, url: link, price, discount: discount ? discount + '% OFF' : null, store: 'Slickdeals', inStock: true, age: 'Recent' };
    });
  } catch(e) {
    console.log('Slickdeals error:', e.message);
    return [];
  }
}

// DealNews RSS
async function getDealnews(keyword) {
  try {
    const url = `https://www.dealnews.com/rss/topdeals.rss`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.filter(i => i.toLowerCase().includes(keyword.toLowerCase())).slice(0, 10).map(item => {
      const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] || item.match(/<title>(.*?)<\/title>/)?.[1] || 'Deal';
      const link = item.match(/<link>(.*?)<\/link>/)?.[1] || '#';
      const price = title.match(/\$[\d,]+\.?\d*/)?.[0] || null;
      return { title, url: link, price, store: 'DealNews', inStock: true, age: 'Recent' };
    });
  } catch(e) { return []; }
}

// Main search endpoint
app.get('/search', async (req, res) => {
  const { keyword = 'needoh', zip = '75034' } = req.query;
  try {
    const [targetResults, walmartResults, bestbuyResults, dealResults, dealnewsResults] = await Promise.all([
      checkTarget(keyword),
      checkWalmart(keyword),
      checkBestBuy(keyword),
      getSlickdeals(keyword),
      getDealnews(keyword)
    ]);
    const allResults = [
      ...targetResults,
      ...walmartResults,
      ...bestbuyResults,
      ...dealResults,
      ...dealnewsResults
    ];
    res.json({
      success: true,
      keyword,
      zip,
      timestamp: new Date().toISOString(),
      total: allResults.length,
      results: {
        target: targetResults,
        walmart: walmartResults,
        bestbuy: bestbuyResults,
        deals: dealResults,
        dealnews: dealnewsResults,
        all: allResults
      }
    });
  } catch(e) {
    res.json({ success: false, error: e.message });
  }
});

app.get('/', (req, res) => res.json({ status: 'Deal Soldier backend is live', version: '2.0', endpoints: ['/search?keyword=needoh&zip=75034'] }));

app.listen(PORT, () => console.log(`Deal Soldier v2 running on port ${PORT}`));
