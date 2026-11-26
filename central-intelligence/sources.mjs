import roster from "./logos/roster.json" with { type: "json" };

export const publishers = [
  { name: "Business Daily", feed: "https://www.businessdailyafrica.com/service/rss/bd/1939132/feed.rss",
    domains: ["businessdailyafrica.com"], imageDomains: ["businessdailyafrica.com", "nation.africa"] },
  { name: "The Standard", feed: "https://www.standardmedia.co.ke/rss/business.php",
    domains: ["standardmedia.co.ke"], imageDomains: ["standardmedia.co.ke"] }
];

const issuerAliases = {
  SCOM: ["Safaricom"], KCB: ["KCB Group", "KCB Bank", "KCB"], EQTY: ["Equity Group", "Equity Bank"],
  ABSA: ["Absa Bank", "Absa Kenya", "Absa"], KPLC: ["Kenya Power", "KPLC"], KEGN: ["KenGen"],
  COOP: ["Co-operative Bank"], EABL: ["East African Breweries", "EABL"], NCBA: ["NCBA"],
  SBIC: ["Stanbic Holdings", "Stanbic Bank"], BAMB: ["Bamburi Cement"], BAT: ["BAT Kenya"],
  KQ: ["Kenya Airways"], NSE: ["Nairobi Securities Exchange"],
  AMAC: ["Africa Mega Agricorp", "Kenya Orchards", "AMAC PLC"],
  CABL: ["EA Cables", "E.A. Cables", "East Africa Cables"], CGEN: ["Car and General"],
  HFCK: ["Housing Finance Group", "HF Group"], KPC: ["Kenya Pipeline", "KPC"],
  IMH: ["I&M Bank", "I and M Group"], QMRT: ["QuickMart", "Quick Mart"],
  SCBK: ["Standard Chartered Kenya", "StanChart Kenya"], SCAN: ["Scangroup"],
  SLAM: ["Sanlam Kenya", "Sanlam Allianz Kenya"], TCL: ["Trans-Century"]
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

async function boundedText(response, limit) {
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
  if (/\b(?:dividends?|buybacks?|rights issue|stock split|bonus issue)\b/i.test(title)) return "corporate action";
  if (/\b(?:financial results|earnings|profit|revenue|annual report|quarterly results)\b/i.test(title)) return "results";
  if (/\b(?:interest rates?|inflation|central bank|monetary policy|exchange rates?)\b/i.test(title)) return "macro";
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
  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)) {
    const item = match[1];
    const field = name => xmlText(item.match(new RegExp("<" + name + "\\b[^>]*>([\\s\\S]*?)<\\/" + name + "\\s*>", "i"))?.[1] ?? "");
    const title = field("title").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 220);
    const url = approvedURL(field("link"), publisher.domains);
    if (!title || !url) continue;
    const stamp = Date.parse(field("pubDate"));
    const photoItem = item.replace(/<(?:media:content|enclosure)\b[^>]*type\s*=\s*["']video\/[^>]+>/gi, "");
    const mediaTag = photoItem.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl\s*=\s*["']([^"']+)["']/i)?.[1];
    const descriptionImage = field("description").match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    const imageURL = approvedURL(xmlText(mediaTag ?? descriptionImage ?? ""), publisher.imageDomains);
    const tickers = identifyIssuers(title);
    stories.push({ title, url, publisher: publisher.name, imageURL, videoURL: declaredVideo(item, publisher), tickers, category: classify(title),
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
