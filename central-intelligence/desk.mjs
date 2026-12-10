/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/desk.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { researchEvents } from "./events.mjs";
import roster from "./logos/roster.json" with { type: "json" };

const hour = 3_600_000;
const day = 24 * hour;
const followUpChecks = {
  deal: { nextCheck: "Look for issuer or regulator confirmation and transaction terms.",
    supporting: "An official notice specifies the parties, consideration and approvals.",
    weakening: "An issuer denial, withdrawal or unresolved approval contradicts the reported transaction." },
  results: { nextCheck: "Compare the signed results with the prior comparable reporting period.",
    supporting: "The filing confirms the reported change in earnings and operating cash flow.",
    weakening: "A one-off item, restatement or weaker cash conversion changes the interpretation." },
  "corporate action": { nextCheck: "Check the issuer notice and exchange timetable for terms and effective dates.",
    supporting: "The issuer and exchange publish matching terms and effective dates.",
    weakening: "A revised notice, delayed approval or conflicting timetable changes how the action can be assessed." }
};

const timeline = event => event.evidence.map(item => item.url);
const newestFirst = (a, b) => b.lastEvidenceAt.localeCompare(a.lastEvidenceAt) || a.id.localeCompare(b.id);

async function catalystID(event) {
  const anchor = event.evidence.at(-1).url;
  const input = new TextEncoder().encode(JSON.stringify([event.ticker, event.type, anchor]));
  const digest = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
}

function mergeEvidence(previous, current) {
  const byURL = new Map(previous.map(item => [item.url, item]));
  for (const item of current) byURL.set(item.url, item);
  return [...byURL.values()].sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url)).slice(0, 8);
}

function hasFreshCorroboration(event) {
  const current = event.evidence.filter(item => item.sourceStatus === "indexed");
  if (current.some(item => item.dateBasis === "first indexed")) return true;
  const headlines = new Set(current.map(item => item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()));
  return new Set(current.map(item => item.source)).size >= 2 && headlines.size >= 2;
}

export async function buildDesk(edition, prior, mode) {
  const asOf = edition.checkedAt;
  const now = Date.parse(asOf);
  const { events } = researchEvents(edition, new URLSearchParams("limit=30"));
  const previous = new Map((prior?.followUps ?? []).filter(item => Date.parse(item.lastEvidenceAt) >= now - 30 * day)
    .map(item => [item.id, item]));
  const candidates = events.map(event => {
    const links = new Set(timeline(event));
    const last = [...previous.values()].find(item => item.ticker === event.ticker && item.type === event.type &&
      timeline(item).some(url => links.has(url)));
    if (last) previous.delete(last.id);
    return { event, last };
  });
  const updated = await Promise.all(candidates.map(async ({ event, last }) => {
    const newEvidence = !last ||
      event.evidence.some(item => !last.evidence.some(old => old.url === item.url && old.title === item.title));
    const firstSeenAt = last?.firstSeenAt ?? asOf;
    const lastEvidenceAt = last && last.lastEvidenceAt > event.lastEvidenceAt ? last.lastEvidenceAt : event.lastEvidenceAt;
    const notifyAt = last?.notifyAt ?? (prior && newEvidence && now - Date.parse(event.lastEvidenceAt) <= 6 * hour &&
      hasFreshCorroboration(event) ? asOf : null);
    const evidence = mergeEvidence(last?.evidence ?? [], event.evidence);
    return {
      ...event, id: last?.id ?? await catalystID(event), firstSeenAt, lastEvidenceAt, notifyAt, evidence,
      issuerEvidence: evidence.some(item => item.dateBasis === "first indexed"),
      sourceCount: new Set(evidence.map(item => item.source)).size,
      nextCheck: followUpChecks[event.type].nextCheck
    };
  }));
  const followUps = [...updated, ...previous.values()].sort(newestFirst).slice(0, 40).map(item => ({
    ...item, status: now - Date.parse(item.lastEvidenceAt) > 48 * hour ? "awaiting update"
      : now - Date.parse(item.firstSeenAt) <= 6 * hour ? "new" : "developing"
  }));
  const alerts = [
    ...followUps.filter(item => item.notifyAt).map(item => ({
      id: item.id, ticker: item.ticker, type: item.type, headline: item.headline, triggeredAt: item.notifyAt
    })),
    ...(prior?.alerts ?? [])
  ].filter(item => Date.parse(item.triggeredAt) >= now - 48 * hour);
  const sources = {
    issuer: edition.coverage ?? null,
    publishers: edition.news.feeds.map(({ publisher, status, lastSuccessAt }) => ({ publisher, status, lastSuccessAt })),
    lastFullCheckAt: mode === "full" ? asOf : prior?.sources.lastFullCheckAt ?? null,
    lastNewsCheckAt: asOf
  };
  const quoteReport = edition.market.report;
  return {
    asOf, sources, followUps,
    alerts: [...new Map(alerts.map(item => [item.id, item])).values()]
      .sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt) || a.id.localeCompare(b.id)).slice(0, 30),
    pulse: {
      publicationCount: edition.news.articles.length,
      coveredTickers: new Set(events.map(item => item.ticker)).size,
      activeCatalysts: followUps.filter(item => item.status !== "awaiting update").length,
      quoteStatus: edition.market.status, quoteDate: quoteReport.quoteDate, comparableSymbols: quoteReport.paired
    }
  };
}

export function deskView(desk, params) {
  const values = params.get("tickers");
  const symbols = values === null ? null : new Set(values.split(",").map(ticker => roster.aliases[ticker] ?? ticker));
  if (symbols && (values.length > 259 || symbols.size > 20 ||
      [...symbols].some(ticker => !Object.hasOwn(roster.companies, ticker)))) return null;
  const selected = item => !symbols || symbols.has(item.ticker);
  const followUps = desk.followUps.filter(selected).slice(0, 15);
  const scenarios = followUps.filter(item => item.status !== "awaiting update").slice(0, 3).map(item => ({
    id: item.id, ticker: item.ticker, headline: item.headline,
    supporting: followUpChecks[item.type].supporting, weakening: followUpChecks[item.type].weakening,
    sourceURL: item.evidence[0].url
  }));
  return { asOf: desk.asOf, pulse: desk.pulse, sources: desk.sources, followUps, scenarios };
}

export function archiveEntry(desk, brief) {
  return {
    asOf: desk.asOf, pulse: desk.pulse, sources: desk.sources,
    catalysts: desk.followUps.slice(0, 5).map(({ ticker, type, headline, status, evidence }) =>
      ({ ticker, type, headline, status, sourceURL: evidence[0].url })),
    briefingStatus: brief.status
  };
}
