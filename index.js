const express = require('express');
const fetch = require('node-fetch');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Slickdeals RSS - actually works, no blocking
async function getSlickdeals(keyword) {
  try {
    const url = `https://slickdeals.net/newsearch.php?mode=frontpage&searcharea=deals&searchin=first&rss=1&q=${encodeURIComponent(keyword)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.slice(0, 15).map(item => {
      const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] || item.match(/<title>(.*?)<\/title>/)?.[1] || 'Deal';
      const link = item.match(/<link>(.*?)<\/link>/)?.[1] || '#';
      const desc = item.match(/<description><!\[CDATA\[(.*?)\]\]><\/description>/)?.[1] || '';
      const price = (title + desc).match(/\$[\d,]+\.?\d*/)?.[0] || null;
      const discount = (title + desc).match(/(\d+)%\s*off/i)?.[1];
      const pubDate = item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] || '';
      return { title, url: link, price, discount: discount ? discount + '% OFF' : null, store: 'Slickdeals', inStock: true, pubDate, source: 'Slickdeals' };
    });
  } catch(e) { return []; }
}

// DealNews RSS - open feed
async function getDealnews() {
  try {
    const url = `https://www.dealnews.com/rss/topdeals.rss`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.slice(0, 15).map(item => {
      const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] || item.match(/<title>(.*?)<\/title>/)?.[1] || 'Deal';
      const link = item.match(/<link>(.*?)<\/link>/)?.[1] || '#';
      const price = title.match(/\$[\d,]+\.?\d*/)?.[0] || null;
      const discount = title.match(/(\d+)%\s*off/i)?.[1];
      const pubDate = item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] || '';
      return { title, url: link, price, discount: discount ? discount + '% OFF' : null, store: 'DealNews', inStock: true, pubDate, source: 'DealNews' };
    });
  } catch(e) { return []; }
}

// 9to5Toys RSS - open feed, great for electronics and toy drops
async function get9to5toys(keyword) {
  try {
    const url = `https://9to5toys.com/feed/`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.filter(i => !keyword || i.toLowerCase().includes(keyword.toLowerCase())).slice(0, 10).map(item => {
      const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] || item.match(/<title>(.*?)<\/title>/)?.[1] || 'Deal';
      const link = item.match(/<link>(.*?)<\/link>/)?.[1] || '#';
      const price = title.match(/\$[\d,]+\.?\d*/)?.[0] || null;
      const pubDate = item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] || '';
      return { title, url: link, price, discount: null, store: '9to5Toys', inStock: true, pubDate, source: '9to5Toys' };
    });
  } catch(e) { return []; }
}

// Brad's Deals RSS - open feed
async function getBradsDeals(keyword) {
  try {
    const url = `https://www.bradsdeals.com/blog/feed`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.filter(i => !keyword || i.toLowerCase().includes(keyword.toLowerCase())).slice(0, 10).map(item => {
      const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] || item.match(/<title>(.*?)<\/title>/)?.[1] || 'Deal';
      const link = item.match(/<link>(.*?)<\/link>/)?.[1] || '#';
      const price = title.match(/\$[\d,]+\.?\d*/)?.[0] || null;
      const pubDate = item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] || '';
      return { title, url: link, price, discount: null, store: "Brad's Deals", inStock: true, pubDate, source: 'BradsDeals' };
    });
  } catch(e) { return []; }
}

// Reddit deals - open JSON API
async function getRedditDeals(keyword) {
  try {
    const url = `https://www.reddit.com/r/deals/search.json?q=${encodeURIComponent(keyword)}&sort=new&limit=15&restrict_sr=1`;
    const res = await fetch(url, { headers: { 'User-Agent': 'DealSoldier/1.0' } });
    const data = await res.json();
    const posts = data?.data?.children || [];
    return posts.map(p => ({
      title: p.data.title,
      url: p.data.url || 'https://reddit.com' + p.data.permalink,
      price: p.data.title.match(/\$[\d,]+\.?\d*/)?.[0] || null,
      discount: p.data.title.match(/(\d+)%\s*off/i)?.[1] ? p.data.title.match(/(\d+)%\s*off/i)[1] + '% OFF' : null,
      store: 'Reddit/Deals',
      inStock: true,
      votes: p.data.score,
      pubDate: new Date(p.data.created_utc * 1000).toUTCString(),
      source: 'Reddit'
    }));
  } catch(e) { return []; }
}

// Main search
app.get('/search', async (req, res) => {
  const { keyword = 'needoh', zip = '75034' } = req.query;
  try {
    const [slickdeals, dealnews, toys, brad, reddit] = await Promise.all([
      getSlickdeals(keyword),
      getDealnews(),
      get9to5toys(keyword),
      getBradsDeals(keyword),
      getRedditDeals(keyword)
    ]);

    const all = [...slickdeals, ...dealnews, ...toys, ...brad, ...reddit]
      .sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

    res.json({
      success: true,
      keyword,
      zip,
      timestamp: new Date().toISOString(),
      total: all.length,
      results: { slickdeals, dealnews, toys, brad, reddit, all }
    });
  } catch(e) {
    res.json({ success: false, error: e.message });
  }
});

app.get('/', (req, res) => res.json({ 
  status: 'Deal Soldier backend is live', 
  version: '3.0',
  endpoints: ['/search?keyword=needoh&zip=75034']
}));

app.listen(PORT, () => console.log(`Deal Soldier v3 running on port ${PORT}`));
