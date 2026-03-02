// Non-sebuf: returns XML RSS aggregation for Nepal-focused intelligence feeds
import { getCorsHeaders } from './_cors.js';

export const config = { runtime: 'edge' };

const SUPPORTED_TOPICS = new Set([
  'general',
  'world',
  'politics',
  'election',
  'security',
  'government',
  'economy',
  'finance',
  'markets',
  'energy',
  'disaster',
  'southasia',
  'asia',
  'middleeast',
  'africa',
  'latam',
  'analysis',
  'thinktanks',
  'development',
  'social',
  'diaspora',
  'tech',
  'ai',
  'all',
]);

const SUPPORTED_WINDOWS = new Set(['1h', '6h', '24h', '48h', '7d', 'all']);
const WINDOW_TO_GOOGLE_WHEN = {
  '1h': 'when:1h',
  '6h': 'when:6h',
  '24h': 'when:1d',
  '48h': 'when:2d',
  '7d': 'when:7d',
};

const FEED_TIMEOUT_MS = 12_000;
const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 120;
const DEFAULT_SOURCE_CAP = 20;
const MIN_TOPIC_ITEMS = 16;

function googleQuery(query, locale = { hl: 'en-US', gl: 'US', ceid: 'US:en' }) {
  const q = encodeURIComponent(query);
  const { hl, gl, ceid } = locale;
  return `https://news.google.com/rss/search?q=${q}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
}

const NEPAL_SOURCES = {
  general: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'OnlineKhabar English', url: 'https://english.onlinekhabar.com/feed' },
    { name: 'Nepal News', url: 'https://www.nepalnews.com/feed/' },
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'Google Nepal Top', url: googleQuery('(Nepal OR Kathmandu OR Pokhara OR Biratnagar OR Nepal government) when:3d') },
    { name: 'Google Nepal Nepali', url: googleQuery('(नेपाल OR काठमाडौँ OR पोखरा OR नेपाल सरकार OR नेपाली) when:3d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  world: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'Google Nepal World', url: googleQuery('(Nepal OR Kathmandu OR Nepali) (diplomacy OR summit OR foreign policy OR international) when:7d') },
    { name: 'Google Nepal Global Nepali', url: googleQuery('(नेपाल OR नेपाली) (विदेश OR कूटनीति OR अन्तर्राष्ट्रिय) when:7d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  politics: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'OnlineKhabar English', url: 'https://english.onlinekhabar.com/feed' },
    { name: 'Google Nepal Politics', url: googleQuery('(Nepal parliament OR Nepal election OR Kathmandu government OR House of Representatives Nepal OR Nepali Congress OR UML OR Maoist Centre) when:7d') },
    { name: 'Google Nepal Politics Nepali', url: googleQuery('(नेपाल राजनीति OR निर्वाचन OR संसद OR प्रतिनिधि सभा OR नेपाली कांग्रेस OR एमाले) when:7d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  election: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'Google Nepal Election', url: googleQuery('(Nepal election OR House of Representatives Nepal OR Election Commission Nepal OR ECN Nepal) when:14d') },
    { name: 'Google Nepal Election Nepali', url: googleQuery('(नेपाल निर्वाचन OR प्रतिनिधि सभा OR निर्वाचन आयोग नेपाल) when:14d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  security: [
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'OnlineKhabar English', url: 'https://english.onlinekhabar.com/feed' },
    { name: 'Google Nepal Security', url: googleQuery('(Nepal Army OR Nepal Police OR APF Nepal OR border security Nepal OR national security Nepal OR crime Nepal) when:14d') },
    { name: 'Google Nepal Security Nepali', url: googleQuery('(नेपाल सेना OR नेपाल प्रहरी OR सीमा सुरक्षा OR सुरक्षा OR अपराध) when:14d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  government: [
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Google Nepal Government', url: googleQuery('(site:nepal.gov.np OR site:moha.gov.np OR site:mofa.gov.np OR "Government of Nepal" OR "Election Commission Nepal") when:14d') },
    { name: 'Google Nepal Cabinet', url: googleQuery('(Nepal cabinet OR ministry Nepal OR government decision Nepal OR federal government Nepal OR provincial government Nepal) when:7d') },
  ],
  economy: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Nepal News', url: 'https://www.nepalnews.com/feed/' },
    { name: 'Google Nepal Economy', url: googleQuery('(Nepal economy OR NEPSE OR hydropower Nepal OR remittance Nepal OR tourism Nepal OR inflation Nepal OR GDP Nepal) when:7d') },
    { name: 'Google Nepal Finance', url: googleQuery('(Nepal Rastra Bank OR budget Nepal OR fiscal policy Nepal OR Nepal trade deficit OR customs Nepal) when:14d') },
  ],
  finance: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Nepal News', url: 'https://www.nepalnews.com/feed/' },
    { name: 'Google Nepal Financial', url: googleQuery('(NEPSE OR Nepal stock exchange OR Nepal Rastra Bank OR banking Nepal OR financial sector Nepal OR insurance Nepal OR microfinance Nepal) when:14d') },
    { name: 'Google Nepal Markets Nepali', url: googleQuery('(नेप्से OR नेपाल राष्ट्र बैंक OR बैंकिङ OR शेयर बजार OR वित्तीय) when:14d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  markets: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Google Nepal Markets', url: googleQuery('(NEPSE OR Nepal stock market OR share market Nepal OR bonus share Nepal OR IPO Nepal) when:14d') },
    { name: 'Google Nepal Markets Nepali', url: googleQuery('(नेप्से OR शेयर बजार OR आईपीओ OR लगानीकर्ता) when:14d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  energy: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'Google Nepal Energy', url: googleQuery('(Nepal hydropower OR Nepal Electricity Authority OR electricity export Nepal OR transmission line Nepal OR renewable Nepal OR solar Nepal) when:14d') },
    { name: 'Google Nepal Energy Nepali', url: googleQuery('(जलविद्युत OR विद्युत OR नेपाल विद्युत प्राधिकरण OR प्रसारण लाइन OR ऊर्जा) when:14d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  disaster: [
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'Nepal News', url: 'https://www.nepalnews.com/feed/' },
    { name: 'Google Nepal Disaster', url: googleQuery('(Nepal earthquake OR landslide Nepal OR flood Nepal OR monsoon Nepal OR avalanche Nepal) when:14d') },
    { name: 'Google Nepal Weather', url: googleQuery('(DHM Nepal OR weather Nepal OR disaster response Nepal OR climate Nepal) when:14d') },
  ],
  southasia: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Google South Asia Nepal', url: googleQuery('(Nepal India relation OR Nepal China relation OR South Asia Himalaya OR Nepal Bhutan OR Tibet Nepal border) when:14d') },
    { name: 'Google Regional Diplomacy', url: googleQuery('(SAARC OR BIMSTEC OR South Asia diplomacy Nepal) when:30d') },
  ],
  asia: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Google Nepal Asia', url: googleQuery('(Nepal OR Kathmandu) (India OR China OR Bhutan OR Bangladesh OR Pakistan OR South Asia OR Himalaya OR SAARC OR BIMSTEC) when:14d') },
    { name: 'Google Nepal Asia Nepali', url: googleQuery('(नेपाल OR काठमाडौँ) (भारत OR चीन OR भूटान OR बङ्गलादेश OR दक्षिण एशिया) when:14d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  middleeast: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'OnlineKhabar English', url: 'https://english.onlinekhabar.com/feed' },
    { name: 'Google Nepal Middle East', url: googleQuery('(Nepal OR Nepali) (Middle East OR Gulf OR Qatar OR UAE OR Saudi Arabia OR Kuwait OR Oman OR Bahrain OR migrant workers) when:14d') },
    { name: 'Google Nepal Gulf Nepali', url: googleQuery('(नेपाली OR नेपाल) (खाडी OR कतार OR साउदी OR दुबई OR युएई OR रोजगारी) when:14d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  africa: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Google Nepal Africa', url: googleQuery('(Nepal OR Nepali) (Africa OR Sudan OR South Africa OR Kenya OR Ethiopia OR peacekeeping) when:30d') },
  ],
  latam: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Google Nepal Latin America', url: googleQuery('(Nepal OR Nepali) (Latin America OR Brazil OR Argentina OR Chile OR Peru OR Mexico OR Colombia) when:30d') },
  ],
  analysis: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Nepal News', url: 'https://www.nepalnews.com/feed/' },
    { name: 'Google Nepal Geopolitics', url: googleQuery('(Nepal geopolitics OR Nepal strategic OR Nepal foreign policy OR Nepal think tank) when:30d') },
    { name: 'Google Nepal Strategic', url: googleQuery('(Himalayan geopolitics OR Nepal strategic affairs OR Nepal security analysis) when:30d') },
  ],
  thinktanks: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Google Nepal Think Tanks', url: googleQuery('(Nepal policy report OR Nepal strategic analysis OR ICIMOD OR IIDS Nepal OR Nepal think tank OR South Asia policy Nepal) when:30d') },
    { name: 'Google Nepal Research Nepali', url: googleQuery('(नेपाल नीति विश्लेषण OR अनुसन्धान OR रणनीति OR प्रतिवेदन) when:30d', { hl: 'ne', gl: 'NP', ceid: 'NP:ne' }) },
  ],
  development: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'The Rising Nepal', url: 'https://risingnepaldaily.com/rss' },
    { name: 'Google Nepal Development', url: googleQuery('(Nepal infrastructure OR road project Nepal OR hydropower project Nepal OR reconstruction Nepal OR development project Nepal) when:14d') },
    { name: 'Google Nepal Aid', url: googleQuery('(Nepal World Bank OR ADB Nepal OR donor funding Nepal OR development partner Nepal) when:30d') },
  ],
  social: [
    { name: 'OnlineKhabar English', url: 'https://english.onlinekhabar.com/feed' },
    { name: 'Nepal News', url: 'https://www.nepalnews.com/feed/' },
    { name: 'Google Nepal Social', url: googleQuery('(Nepal protest OR Nepal civil society OR Nepal education OR Nepal health OR Nepal labour) when:14d') },
  ],
  diaspora: [
    { name: 'Kathmandu Post', url: 'https://kathmandupost.com/rss' },
    { name: 'Nepal News', url: 'https://www.nepalnews.com/feed/' },
    { name: 'Google Nepal Diaspora', url: googleQuery('(Nepali diaspora OR Nepali community abroad OR NRN Nepal OR Nepali migrant workers) when:30d') },
  ],
  tech: [
    { name: 'OnlineKhabar English', url: 'https://english.onlinekhabar.com/feed' },
    { name: 'Google Nepal Tech', url: googleQuery('(Nepal startup OR Nepal technology OR Nepal IT OR Kathmandu tech OR Nepal AI OR Nepal software) when:14d') },
    { name: 'Google Nepal Digital', url: googleQuery('(Nepal digital economy OR Nepal fintech OR Nepal telecom OR Nepal cyber OR e-governance Nepal) when:14d') },
  ],
  ai: [
    { name: 'OnlineKhabar English', url: 'https://english.onlinekhabar.com/feed' },
    { name: 'Google Nepal AI', url: googleQuery('(Nepal AI OR Nepal artificial intelligence OR Nepal machine learning OR Nepal data science OR Nepal digital policy) when:21d') },
    { name: 'Google South Asia AI', url: googleQuery('(South Asia AI OR India AI policy OR China AI policy) (Nepal OR Kathmandu OR Himalaya) when:21d') },
  ],
};

const LOCAL_SOURCE_HINTS = ['kathmandu post', 'onlinekhabar', 'nepal news', 'the rising nepal'];

const NEPAL_CONTEXT_TERMS = [
  'nepal', 'nepali', 'kathmandu', 'pokhara', 'biratnagar', 'lumbini',
  'नेपाल', 'नेपाली', 'काठमाडौँ', 'पोखरा',
];

const TOPIC_RELEVANCE_RULES = {
  world: { include: ['foreign policy', 'diplomacy', 'summit', 'international', 'bilateral', 'multilateral', 'government', 'parliament', 'economy', 'election', 'security', 'development', 'trade', 'कूटनीति', 'अन्तर्राष्ट्रिय', 'सरकार'], requireNepalContext: true, minScore: 10 },
  politics: { include: ['politics', 'parliament', 'cabinet', 'prime minister', 'minister', 'party', 'coalition', 'supreme court', 'policy', 'राजनीति', 'संसद', 'सरकार'], minScore: 10 },
  election: { include: ['election', 'poll', 'vote', 'voting', 'ballot', 'candidate', 'constituency', 'election commission', 'निर्वाचन', 'मतदान', 'उम्मेदवार'], minScore: 10 },
  security: { include: ['security', 'army', 'police', 'apf', 'border', 'crime', 'defense', 'military', 'intelligence', 'सुरक्षा', 'सेना', 'प्रहरी'], minScore: 10 },
  government: { include: ['government', 'cabinet', 'ministry', 'minister', 'parliament', 'ordinance', 'federal', 'provincial', 'policy', 'commission', 'सरकार', 'मन्त्रालय', 'मन्त्री'], minScore: 10 },
  economy: { include: ['economy', 'economic', 'inflation', 'gdp', 'budget', 'fiscal', 'trade', 'export', 'import', 'remittance', 'tourism', 'industry', 'tax', 'revenue', 'nepse', 'banking', 'hydropower', 'stock', 'market', 'अर्थतन्त्र', 'बजेट', 'राजस्व'], minScore: 10 },
  finance: { include: ['bank', 'banking', 'nepse', 'stock', 'share', 'ipo', 'bond', 'loan', 'credit', 'insurance', 'microfinance', 'rastra bank', 'financial', 'बैंक', 'नेप्से', 'शेयर', 'वित्तीय'], minScore: 10 },
  markets: { include: ['nepse', 'stock', 'share', 'ipo', 'secondary market', 'index', 'trading', 'investor', 'नेप्से', 'शेयर बजार', 'आईपिओ'], minScore: 10 },
  energy: { include: ['hydropower', 'energy', 'electricity', 'power', 'transmission', 'grid', 'nea', 'renewable', 'solar', 'fuel', 'petroleum', 'ऊर्जा', 'विद्युत', 'जलविद्युत'], minScore: 10 },
  disaster: { include: ['earthquake', 'landslide', 'flood', 'monsoon', 'avalanche', 'disaster', 'rainfall', 'rescue', 'relief', 'weather', 'भूकम्प', 'पहिरो', 'बाढी'], minScore: 10 },
  southasia: { include: ['india', 'china', 'bhutan', 'bangladesh', 'pakistan', 'south asia', 'saarc', 'bimstec', 'himalaya', 'tibet'], requireNepalContext: true, minScore: 12 },
  asia: { include: ['india', 'china', 'bhutan', 'bangladesh', 'pakistan', 'south asia', 'saarc', 'bimstec', 'himalaya', 'tibet'], requireNepalContext: true, minScore: 12 },
  middleeast: { include: ['middle east', 'gulf', 'qatar', 'uae', 'saudi', 'kuwait', 'oman', 'bahrain', 'doha', 'dubai', 'riyadh', 'israel', 'iran', 'iraq', 'syria', 'lebanon', 'palestine', 'hamas', 'houthi', 'migrant worker', 'labour', 'foreign employment', 'खाडी', 'कतार', 'दुबई'], requireNepalContext: true, minScore: 10 },
  africa: { include: ['africa', 'kenya', 'ethiopia', 'south africa', 'sudan', 'nigeria', 'peacekeeping'], requireNepalContext: true, minScore: 12 },
  latam: { include: ['latin america', 'brazil', 'argentina', 'chile', 'peru', 'mexico', 'colombia', 'venezuela'], requireNepalContext: true, minScore: 12 },
  analysis: { include: ['analysis', 'report', 'policy', 'research', 'strategic', 'geopolitics', 'foreign policy'], minScore: 8 },
  thinktanks: { include: ['analysis', 'report', 'research', 'policy', 'think tank', 'icimod', 'iids', 'strategy'], minScore: 8 },
  development: { include: ['infrastructure', 'project', 'development', 'road', 'bridge', 'airport', 'construction', 'aid', 'donor', 'world bank', 'adb'], minScore: 10 },
  social: { include: ['social', 'education', 'health', 'labour', 'labor', 'community', 'rights', 'protest', 'school', 'hospital', 'शिक्षा', 'स्वास्थ्य', 'श्रम'], minScore: 8 },
  diaspora: { include: ['diaspora', 'migrant', 'worker', 'overseas', 'remittance', 'nrn', 'foreign employment'], minScore: 8 },
  tech: { include: ['tech', 'technology', 'digital', 'startup', 'it', 'ict', 'software', 'telecom', 'internet', 'cyber', 'ai', 'fintech', 'प्रविधि', 'डिजिटल', 'सूचना प्रविधि'], minScore: 10 },
  ai: { include: ['ai', 'artificial intelligence', 'machine learning', 'llm', 'openai', 'anthropic', 'deep learning', 'nepal startup', 'digital policy', 'एआई', 'कृत्रिम बुद्धिमत्ता'], minScore: 9 },
};

const TOPIC_FALLBACKS = {
  world: ['general'],
  politics: ['world', 'general'],
  election: ['politics'],
  security: ['analysis', 'world'],
  government: ['politics'],
  economy: ['finance', 'development'],
  finance: ['economy', 'markets'],
  markets: ['finance', 'economy'],
  energy: ['development', 'economy'],
  disaster: ['general'],
  southasia: ['asia', 'world'],
  asia: ['southasia', 'world'],
  middleeast: ['diaspora', 'southasia'],
  africa: ['world'],
  latam: ['world'],
  analysis: ['thinktanks', 'world'],
  thinktanks: ['analysis', 'world'],
  development: ['economy'],
  social: ['general'],
  diaspora: ['middleeast', 'asia', 'general'],
  tech: ['development', 'economy'],
  ai: ['tech', 'analysis'],
};

const TOPIC_MIN_ITEMS = {
  world: 10,
  politics: 10,
  election: 8,
  security: 8,
  government: 8,
  economy: 8,
  finance: 8,
  markets: 6,
  energy: 8,
  disaster: 8,
  southasia: 8,
  asia: 8,
  middleeast: 6,
  africa: 4,
  latam: 4,
  analysis: 6,
  thinktanks: 6,
  development: 8,
  social: 8,
  diaspora: 6,
  tech: 6,
  ai: 6,
};

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXml(str) {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function parseDate(value) {
  if (!value) return Date.now();
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : Date.now();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? decodeXml(match[1]) : '';
}

function extractItemBlocks(xml) {
  const matches = xml.match(/<item\b[\s\S]*?<\/item>/gi);
  return matches || [];
}

function extractEntryBlocks(xml) {
  const matches = xml.match(/<entry\b[\s\S]*?<\/entry>/gi);
  return matches || [];
}

function parseRssItems(xml, fallbackSource) {
  const itemBlocks = extractItemBlocks(xml);
  const items = [];

  for (const block of itemBlocks) {
    const title = extractTag(block, 'title');
    const link = extractTag(block, 'link');
    if (!title || !link) continue;

    const source = extractTag(block, 'source') || fallbackSource;
    const pubDate = parseDate(extractTag(block, 'pubDate') || extractTag(block, 'dc:date') || extractTag(block, 'updated'));

    items.push({ title, link, source, pubDate });
  }

  if (items.length > 0) return items;

  const entryBlocks = extractEntryBlocks(xml);
  for (const block of entryBlocks) {
    const title = extractTag(block, 'title');
    const hrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i);
    const link = hrefMatch ? decodeXml(hrefMatch[1]) : extractTag(block, 'link');
    if (!title || !link) continue;

    const source = extractTag(block, 'source') || fallbackSource;
    const pubDate = parseDate(extractTag(block, 'published') || extractTag(block, 'updated') || extractTag(block, 'dc:date'));

    items.push({ title, link, source, pubDate });
  }

  return items;
}

async function fetchWithTimeout(url, timeoutMs = FEED_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'WorldMonitor-NepalFeed/1.0 (+https://worldmonitor.app)',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
        'Accept-Language': 'en-US,en;q=0.9,ne;q=0.8',
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

function getSourcesForTopic(topic) {
  if (topic === 'all') {
    const all = Object.values(NEPAL_SOURCES).flat();
    const seen = new Set();
    return all.filter((source) => {
      if (seen.has(source.url)) return false;
      seen.add(source.url);
      return true;
    });
  }

  return NEPAL_SOURCES[topic] || NEPAL_SOURCES.general;
}

function clampLimit(limit) {
  if (!Number.isFinite(limit)) return DEFAULT_LIMIT;
  if (limit < 10) return 10;
  if (limit > MAX_LIMIT) return MAX_LIMIT;
  return Math.floor(limit);
}

function clampSourceCap(value) {
  if (!Number.isFinite(value)) return DEFAULT_SOURCE_CAP;
  if (value < 1) return 1;
  if (value > 50) return 50;
  return Math.floor(value);
}

function normalizeWindow(windowParam) {
  const value = String(windowParam || 'all').toLowerCase();
  return SUPPORTED_WINDOWS.has(value) ? value : 'all';
}

function getWindowCutoff(windowRange, now = Date.now()) {
  const windowMsByRange = {
    '1h': 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '48h': 48 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    'all': Infinity,
  };
  const windowMs = windowMsByRange[windowRange] ?? Infinity;
  return Number.isFinite(windowMs) ? now - windowMs : null;
}

function applyWindowFilter(items, cutoff) {
  if (cutoff == null) return items;
  return items.filter((item) => Number.isFinite(item.pubDate) && item.pubDate >= cutoff);
}

function withWindowAdjustedSources(sources, windowRange) {
  if (windowRange === 'all') return sources;
  const whenToken = WINDOW_TO_GOOGLE_WHEN[windowRange];
  if (!whenToken) return sources;

  return sources.map((source) => {
    if (!source.url.includes('news.google.com/rss/search?')) return source;
    try {
      const parsed = new URL(source.url);
      const currentQuery = parsed.searchParams.get('q') || '';
      const withoutWhen = currentQuery.replace(/\s+when:\d+[hdw]\b/gi, '').trim();
      parsed.searchParams.set('q', `${withoutWhen} ${whenToken}`.trim());
      return { ...source, url: parsed.toString() };
    } catch {
      return source;
    }
  });
}

function dedupeItems(items) {
  const deduped = [];
  const seen = new Set();
  for (const item of items) {
    const key = `${item.link}|${item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

function applySourceCap(items, sourceCap) {
  const bySource = new Map();
  const out = [];
  for (const item of items) {
    const key = item.source || 'unknown';
    const count = bySource.get(key) ?? 0;
    if (count >= sourceCap) continue;
    bySource.set(key, count + 1);
    out.push(item);
  }
  return out;
}

function asLower(value) {
  return String(value || '').toLowerCase();
}

function countKeywordMatches(text, keywords) {
  if (!Array.isArray(keywords) || keywords.length === 0) return 0;
  let count = 0;
  for (const keyword of keywords) {
    if (text.includes(asLower(keyword))) count += 1;
  }
  return count;
}

function isLikelyLocalSource(source) {
  const lower = asLower(source);
  return LOCAL_SOURCE_HINTS.some((hint) => lower.includes(hint));
}

function scoreItemForTopic(item, topic) {
  const rule = TOPIC_RELEVANCE_RULES[topic];
  if (!rule) return { score: 0, includeMatches: 0, nepalMatches: 0 };

  const text = asLower(`${item.title} ${item.source}`);
  const includeMatches = countKeywordMatches(text, rule.include);
  const nepalMatches = countKeywordMatches(text, NEPAL_CONTEXT_TERMS);
  const localSource = isLikelyLocalSource(item.source);

  let score = includeMatches * 7;
  score += nepalMatches * 4;
  if (localSource) score += 3;
  if (rule.requireNepalContext && nepalMatches === 0 && !localSource) score -= 20;
  if (includeMatches === 0) score -= 10;

  return { score, includeMatches, nepalMatches };
}

function rankAndFilterItemsForTopic(items, topic) {
  if (topic === 'general' || topic === 'all') {
    const byTime = [...items];
    byTime.sort((a, b) => b.pubDate - a.pubDate);
    return byTime;
  }

  const rule = TOPIC_RELEVANCE_RULES[topic];
  if (!rule) return items;

  const scored = items.map((item) => ({
    item,
    ...scoreItemForTopic(item, topic),
    localSource: isLikelyLocalSource(item.source),
  }));

  const filtered = scored.filter((entry) => {
    if (rule.requireNepalContext && entry.nepalMatches === 0 && !entry.localSource) return false;
    if (entry.includeMatches === 0) return false;
    return entry.score >= (rule.minScore ?? 1);
  });

  filtered.sort((a, b) => (b.score - a.score) || (b.item.pubDate - a.item.pubDate));
  return filtered.map((entry) => entry.item);
}

async function fetchAggregatedItems(sources) {
  const results = await Promise.allSettled(
    sources.map(async (source) => {
      const response = await fetchWithTimeout(source.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const xml = await response.text();
      return parseRssItems(xml, source.name);
    }),
  );

  const flattened = [];
  for (const result of results) {
    if (result.status === 'fulfilled') {
      flattened.push(...result.value);
    }
  }
  return flattened;
}

function buildRss(items, topic) {
  const generatedAt = new Date().toUTCString();
  const itemXml = items.map((item) => {
    const pubDate = new Date(item.pubDate).toUTCString();
    return `<item>
<title>${escapeXml(item.title)}</title>
<link>${escapeXml(item.link)}</link>
<guid isPermaLink="false">${escapeXml(item.link)}</guid>
<pubDate>${escapeXml(pubDate)}</pubDate>
<source>${escapeXml(item.source)}</source>
<description>${escapeXml(`Nepal Intelligence | ${item.source}`)}</description>
</item>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Nepal Intelligence Feed (${escapeXml(topic)})</title>
    <link>https://worldmonitor.app</link>
    <description>Aggregated Nepal-focused open-source intelligence feed</description>
    <language>en-US</language>
    <lastBuildDate>${escapeXml(generatedAt)}</lastBuildDate>
    ${itemXml}
  </channel>
</rss>`;
}

export default async function handler(req) {
  const requestOrigin = req.headers.get('origin') || '';
  const cors = {
    ...getCorsHeaders(req, 'GET, OPTIONS'),
    // Public read-only endpoint: allow cross-origin readers (desktop/web embeds).
    'Access-Control-Allow-Origin': requestOrigin || '*',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  const requestUrl = new URL(req.url);
  const requestedTopic = (requestUrl.searchParams.get('topic') || 'general').toLowerCase();
  const topic = SUPPORTED_TOPICS.has(requestedTopic) ? requestedTopic : 'general';
  const windowRange = normalizeWindow(requestUrl.searchParams.get('window'));
  const windowCutoff = getWindowCutoff(windowRange);
  const limit = clampLimit(Number(requestUrl.searchParams.get('limit')));
  const rawSourceCap = requestUrl.searchParams.get('sourceCap');
  const sourceCap = clampSourceCap(rawSourceCap == null ? Number.NaN : Number(rawSourceCap));

  const primarySources = withWindowAdjustedSources(getSourcesForTopic(topic), windowRange);

  try {
    let aggregated = applyWindowFilter(await fetchAggregatedItems(primarySources), windowCutoff);
    let deduped = dedupeItems(aggregated);
    let ranked = rankAndFilterItemsForTopic(deduped, topic);

    if (topic !== 'general' && topic !== 'all') {
      const targetMinItems = TOPIC_MIN_ITEMS[topic] ?? MIN_TOPIC_ITEMS;
      const primaryUrls = new Set(primarySources.map((s) => s.url));
      const fallbackTopics = TOPIC_FALLBACKS[topic] ?? ['general'];

      for (const fallbackTopic of fallbackTopics) {
        if (ranked.length >= targetMinItems) break;

        const fallbackSources = withWindowAdjustedSources(getSourcesForTopic(fallbackTopic), windowRange)
          .filter((source) => !primaryUrls.has(source.url));
        if (fallbackSources.length === 0) continue;

        const fallbackItems = await fetchAggregatedItems(fallbackSources);
        aggregated = applyWindowFilter(aggregated.concat(fallbackItems), windowCutoff);
        deduped = dedupeItems(aggregated);
        ranked = rankAndFilterItemsForTopic(deduped, topic);
      }

      if (ranked.length === 0) {
        // Last-resort fallback: keep panel non-empty with freshest Nepal-context items.
        const recencyFirst = [...deduped].sort((a, b) => b.pubDate - a.pubDate);
        ranked = recencyFirst.slice(0, targetMinItems);
      }
    }

    deduped = dedupeItems(ranked);
    deduped.sort((a, b) => b.pubDate - a.pubDate);
    const diversified = applySourceCap(deduped, sourceCap);
    const limited = diversified.slice(0, limit);

    const rss = buildRss(limited, topic);
    return new Response(rss, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=300',
        ...cors,
      },
    });
  } catch (error) {
    console.error('[api/nepal-news] aggregation failed:', error);
    try {
      // Emergency path: return best-effort RSS (never hard-fail the dashboard panel).
      const emergencySources = withWindowAdjustedSources(getSourcesForTopic('general').slice(0, 6), windowRange);
      const emergencyItems = applyWindowFilter(await fetchAggregatedItems(emergencySources), windowCutoff);
      const dedupedEmergency = dedupeItems(emergencyItems).sort((a, b) => b.pubDate - a.pubDate);
      const emergencyRss = buildRss(dedupedEmergency.slice(0, Math.min(limit, 30)), topic);
      return new Response(emergencyRss, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=120',
          'X-WorldMonitor-Mode': 'fallback',
          ...cors,
        },
      });
    } catch (fallbackError) {
      console.error('[api/nepal-news] fallback aggregation failed:', fallbackError);
      const emptyRss = buildRss([], topic);
      return new Response(emptyRss, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=30, s-maxage=30',
          'X-WorldMonitor-Mode': 'empty-fallback',
          ...cors,
        },
      });
    }
  }
}
