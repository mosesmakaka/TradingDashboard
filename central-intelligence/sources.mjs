/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/sources.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import roster from "./logos/roster.json" with { type: "json" };

export const publishers = [
  { name: "Business Daily", feed: "https://www.businessdailyafrica.com/service/rss/bd/1939132/feed.rss",
    domains: ["businessdailyafrica.com"], imageDomains: ["businessdailyafrica.com", "nation.africa"] },
  { name: "The Standard", feed: "https://www.standardmedia.co.ke/rss/business.php",
    domains: ["standardmedia.co.ke"], imageDomains: ["standardmedia.co.ke"] },
  { name: "Nation Africa", feed: "https://nation.africa/service/rss/kenya/1056/feed.rss",
    domains: ["nation.africa"], imageDomains: ["nation.africa"] },
  { name: "Capital FM Business", feed: "https://www.capitalfm.co.ke/business/feed/",
    domains: ["capitalfm.co.ke"], imageDomains: ["capitalfm.co.ke"] },
  { name: "The EastAfrican", feed: "https://www.theeastafrican.co.ke/service/rss/tea/1250204/feed.rss",
    domains: ["theeastafrican.co.ke"], imageDomains: ["theeastafrican.co.ke", "nation.africa"] }
];

const issuerAliases = {
  SCOM: ["Safaricom"], KCB: ["KCB Group", "KCB Bank", "KCB"], EQTY: ["Equity Group", "Equity Bank"],
  ABSA: ["Absa Bank", "Absa Kenya", "Absa"], KPLC: ["Kenya Power", "KPLC"], KEGN: ["KenGen"],
  COOP: ["Co-operative Bank", "Co-op Bank"], EABL: ["East African Breweries", "EABL"], NCBA: ["NCBA"],
  SBIC: ["Stanbic Holdings", "Stanbic Bank"], BAMB: ["Bamburi Cement"], BAT: ["BAT Kenya", "British American Tobacco"],
  KQ: ["Kenya Airways"], NSE: ["Nairobi Securities Exchange"],
  AMAC: ["Africa Mega Agricorp", "Kenya Orchards", "AMAC PLC"],
  BKG: ["BK Group", "Bank of Kigali"], BOC: ["BOC Kenya"], BRIT: ["Britam"],
  CABL: ["EA Cables", "E.A. Cables", "East Africa Cables"], CARB: ["Carbacid"],
  CGEN: ["Car and General"], CIC: ["CIC Insurance", "CIC Group"], CRWN: ["Crown Paints"],
  CTUM: ["Centum", "Centum Investment"], DTK: ["Diamond Trust Bank", "DTB Kenya", "DTB"],
  EGAD: ["Eaagads"], HFCK: ["Housing Finance Group", "HF Group"],
  IMH: ["I&M Bank", "I and M Group"], JUB: ["Jubilee Holdings", "Jubilee Insurance"],
  KNRE: ["Kenya Re", "Kenya Reinsurance"], KPC: ["Kenya Pipeline", "KPC"],
  KUKZ: ["Kakuzi"], LBTY: ["Liberty Kenya"], NBV: ["Nairobi Business Ventures"],
  NMG: ["Nation Media Group", "Nation Media"], QMRT: ["QuickMart", "Quick Mart"],
  SASN: ["Sasini"], SCBK: ["Standard Chartered Kenya", "StanChart Kenya"], SCAN: ["Scangroup"],
  SLAM: ["Sanlam Kenya", "Sanlam Allianz Kenya"], SMER: ["Sameer Africa"],
  TCL: ["Trans-Century"], TOTL: ["TotalEnergies Kenya", "Total Kenya"],
  TPSE: ["TPS Eastern Africa", "Serena Hotels"], UNGA: ["Unga Group"], WTK: ["Williamson Tea"], KAPC: ["Kapchorua Tea"]
};

function normalizedName(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const issuerNames = Object.entries(roster.companies).map(([ticker, issuer]) => [
  ticker, [...new Set([issuer, ...(issuerAliases[ticker] ?? [])].map(normalizedName))]
]);

export function identifyIssuers(title) {
  const normalized = ` ${normalizedName(title)} `;
  const cashtags = new Set([...title.matchAll(/(?:\$|\bNSE\s*:\s*)([A-Z0-9.-]{1,12})\b/gi)].map(match => {
    const ticker = match[1].toUpperCase();
    return roster.aliases[ticker] ?? ticker;
  }));
  return issuerNames.filter(([ticker, names]) => cashtags.has(ticker)
    || names.some(name => normalized.includes(` ${name} `))).map(([ticker]) => ticker);
}

// Issuer-hosted artwork; the app retains its existing bundled marks offline.
const logos = {
  ABSA: "https://www.absabank.co.ke/content/dam/kenya/absa/logos/absa-logo-bg.png",
  KCB: "https://www.kcbgroup.com/images/favicon.ico",
  KEGN: "https://www.kengen.co.ke/wp-content/uploads/2025/03/KenGen_Logo_2020_without_slogan-removebg-preview.png",
  KPLC: "https://kplc.co.ke/images/logo.png"
};

export function issuerMedia(issuer) {
  const assets = [];
  if (logos[issuer.ticker]) assets.push({ role: "logo", url: logos[issuer.ticker], sourceURL: issuer.sourceURL });
  if (issuer.imageURL) assets.push({ role: "companyImage", url: issuer.imageURL, sourceURL: issuer.sourceURL });
  return assets;
}

export function approvedURL(candidate, domains) {
  if (typeof candidate !== "string" || candidate.length > 2048) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !domains.some(domain => url.hostname === domain || url.hostname.endsWith("." + domain))) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

export async function boundedText(response, limit) {
  if (!response.body) throw new Error("Empty source");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return text + decoder.decode();
      total += value.byteLength;
      if (total > limit) throw new Error("Feed exceeds size limit");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}

const entities = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " " };
function xmlText(value) {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name[0] !== "#") return entities[name] ?? match;
    const point = name[1].toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "";
  }).trim();
}

export function classify(title) {
  if (/\b(?:acquisitions?|acquires?|acquired|mergers?|takeovers?|buyouts?|stake sale|stake purchase|tender offer|divestitures?)\b/i.test(title)) return "deal";
  if (/\b(?:dividends?|dps|buybacks?|rights issue|stock split|bonus issue|book closure|agm|shareholder meeting)\b/i.test(title)) return "corporate action";
  if (/\b(?:financial results|earnings|profit|revenue|annual report|quarterly results|half.year|full.year|profit warning|trading update|q[1-4]\s+results)\b/i.test(title)) return "results";
  if (/\b(?:cma|capital markets authority|trading suspension|listing notice|market circular|cbk directive|regulatory|gazette notice)\b/i.test(title)) return "regulatory";
  if (/\b(?:interest rates?|inflation|central bank|monetary policy|exchange rates?|treasury bills?|treasury bonds?|t-bills?|gdp|kenya shilling|fiscal|budget)\b/i.test(title)) return "macro";
  return "market news";
}

export function articleTickers(article) {
  return [...new Set([...(article.tickers ?? []), ...identifyIssuers(article.title)])];
}


function declaredVideo(item, publisher) {
  for (const tag of item.matchAll(/<(?:media:content|enclosure)\b[^>]*>/gi)) {
    if (!/\btype\s*=\s*["']video\/(?:mp4|webm|quicktime)["']/i.test(tag[0])) continue;
    const url = approvedURL(tag[0].match(/\burl\s*=\s*["']([^"']+)/i)?.[1], publisher.imageDomains);
    if (url) return url;
  }
  return null;
}

export function parseFeed(xml, publisher) {
  const stories = [];
  const entries = [
    ...[...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)].map(match => ({ body: match[1], atom: false })),
    ...[...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry\s*>/gi)].map(match => ({ body: match[1], atom: true }))
  ];
  for (const { body: item, atom } of entries) {
    const field = name => xmlText(item.match(new RegExp("<" + name + "\\b[^>]*>([\\s\\S]*?)<\\/" + name + "\\s*>", "i"))?.[1] ?? "");
    const title = field("title").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 220);
    const atomLink = atom ? item.match(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/i)?.[1] : null;
    const url = approvedURL(atomLink ? xmlText(atomLink) : field("link"), publisher.domains);
    if (!title || !url) continue;
    const stamp = Date.parse(atom ? (field("published") || field("updated")) : field("pubDate"));
    const photoItem = item.replace(/<(?:media:content|enclosure)\b[^>]*type\s*=\s*["']video\/[^>]+>/gi, "");
    const mediaTag = photoItem.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl\s*=\s*["']([^"']+)["']/i)?.[1];
    const description = field("description") || field("summary") || field("content:encoded") || field("content");
    const excerpt = description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 280);
    const descriptionImage = description.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    const imageURL = approvedURL(xmlText(mediaTag ?? descriptionImage ?? ""), publisher.imageDomains);
    const tickers = identifyIssuers(title);
    stories.push({ title, url, publisher: publisher.name, excerpt: excerpt || null, imageURL, videoURL: declaredVideo(item, publisher), tickers, category: classify(title),
      publishedAt: Number.isFinite(stamp) ? new Date(stamp).toISOString() : null });
    if (stories.length >= 18) break;
  }
  return stories;
}

export async function fetchPublisher(publisher, fetcher = fetch) {
  const options = { redirect: "manual", signal: AbortSignal.timeout(8500),
    headers: { accept: "application/rss+xml, application/xml, text/xml", "user-agent": "ZiidiCentral/1.0" } };
  let url = publisher.feed;
  for (let redirects = 0; redirects <= 2; redirects++) {
    const response = await fetcher(url, options);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const target = response.headers.get("location");
      await response.body?.cancel();
      url = target && approvedURL(new URL(target, url).href, publisher.domains);
      if (!url) throw new Error("Publisher redirect unavailable");
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Publisher unavailable");
    }
    const articles = parseFeed(await boundedText(response, 1_000_000), publisher);
    if (!articles.length) throw new Error("No publisher items available");
    return articles;
  }
  throw new Error("Too many publisher redirects");
}
