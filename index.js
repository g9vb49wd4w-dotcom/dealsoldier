const express = require('express');
const fetch = require('node-fetch');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

async function checkTarget(keyword, zipcode) {
  try {
    const url = `https://redsky.target.com/redsky_aggregations/v1/web/plp_search_v2?key=9f36ues7t8dy8ofm&channel=WEB&count=24&default_purchasability_filter=true&include_sponsored=true&keyword=${encodeURIComponent(keyword)}&offset=0&platform=desktop&useragent=Mozilla&visitor_id=test`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const data = await res.json();
    const items = data?.data?.search?.products || [];
    return items.slice(0, 10).map(p => ({
      title: p.item?.product_description?.title || 'Unknown',
      price: p.price?.current_retail ? '$' + p.price.current_retail : null,
      inStock: p.availability_status === 'IN_STOCK',
      url: 'https://www.target.com' + (p.item?.enrichment?.buy_url || ''),
      store: 'Target'
    }));
  } catch(e) { return []; }
}

async function checkWalmart(keyword) {
  try {
    const url = `https://www.walmart.com/search?q=${encodeURIComponent(keyword)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' } });
    const html = await res.text();
    const match = html.match(/"name":"([^"]+)","price":(\d+\.?\d*),"available":(true|false)/g) || [];
    return match.slice(0, 10).map(m => {
      const parts = m.match(/"name":"([^"]+)","price":(\d+\.?\d*),"available":(true|false)/);
      return { title: parts?.[1] || 'Walmart Item', price: parts?.[2] ? '$' + parts[2] : null, inStock: parts?.[3] === 'true', url: `https://www.walmart.com/search?q=${encodeURIComponent(keyword)}`, store: 'Walmart' };
    });
  } catch(e) { return []; }
}

async function getSlickdeals(keyword) {
  try {
    const url = `https://slickdeals.net/newsearch.php?mode=frontpage&searcharea=deals&searchin=first&rss=1&q=${encodeURIComponent(keyword)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.slice(0, 10).map(item => {
      const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] || 'Deal';
      const link = item.match(/<link>(.*?)<\/link>/)?.[1] || '#';
      const price = title.match(/\$[\d,]+\.?\d*/)?.[0] || null;
      return { title, url: link, price, store: 'Slickdeals', inStock: true };
    });
  } catch(e) { return []; }
}

app.get('/search', async (req, res) => {
  const { keyword = 'needoh', zip = '75034' } = req.query;
  try {
    const [targetResults, walmartResults, dealResults] = await Promise.all([
      checkTarget(keyword, zip),
      checkWalmart(keyword),
      getSlickdeals(keyword)
    ]);
    res.json({ success: true, keyword, timestamp: new Date().toISOString(), results: { target: targetResults, walmart: walmartResults, deals: dealResults } });
  } catch(e) { res.json({ success: false, error: e.message }); }
});

app.get('/', (req, res) => res.json({ status: 'Deal Soldier backend is live' }));
app.listen(PORT, () => console.log(`Deal Soldier running on port ${PORT}`));
