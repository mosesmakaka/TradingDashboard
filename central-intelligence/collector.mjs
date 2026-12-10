/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/collector.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
const minute = 60_000;

function lastCompleteFull(edition) {
  return edition?.collection ? edition.collection.lastCompleteFullAt : edition?.desk?.sources?.lastFullCheckAt ?? null;
}

export function collectionPlan(previous, requestedMode, now) {
  if (!previous || requestedMode === "full") return { mode: "full", catchUp: false };
  const complete = Date.parse(lastCompleteFull(previous));
  const attempted = Date.parse(previous.desk?.sources?.lastFullCheckAt);
  const fullDue = !Number.isFinite(complete) || now - complete >= 60 * minute;
  const mayRetry = !Number.isFinite(attempted) || now - attempted >= 30 * minute;
  const catchUp = fullDue && mayRetry;
  return { mode: catchUp ? "full" : "news", catchUp };
}

export function collectionHealth(edition, now = Date.now()) {
  const newsAt = edition?.news?.checkedAt ?? edition?.desk?.sources?.lastNewsCheckAt ?? edition?.checkedAt ?? null;
  const lastFullCheckAt = edition?.desk?.sources?.lastFullCheckAt ?? null;
  const lastCompleteFullAt = lastCompleteFull(edition) ?? null;
  const overdue = [];
  const newsAge = now - Date.parse(newsAt);
  const fullAge = now - Date.parse(lastCompleteFullAt);
  if (!Number.isFinite(newsAge) || newsAge >= 30 * minute) overdue.push("news");
  if (!Number.isFinite(fullAge) || fullAge >= 90 * minute) overdue.push("full");
  const issues = [...(edition?.collection?.lastFullIssues ?? [])];
  const feeds = edition?.news?.feeds ?? [];
  if (feeds.length && !feeds.some(feed => feed.status === "indexed")) issues.push("publisher-feeds");
  if (edition?.coverage?.monitored && !edition.coverage.indexed) issues.push("issuer-sources");
  if (edition?.marketNotes?.length && !edition.marketNotes.some(source => source.status === "indexed")) issues.push("official-sources");
  if (edition?.indicators?.items?.length && !edition.indicators.items.some(item => item.status === "indexed")) issues.push("indicators");
  return {
    state: !edition ? "awaiting-first-edition" : overdue.length ? "delayed" : issues.length ? "partial" : "current",
    newsIntervalMinutes: 15, fullIntervalMinutes: 60, lastNewsCheckAt: newsAt, lastFullCheckAt, lastCompleteFullAt,
    lastMode: edition?.collection?.mode ?? null, lastRunWasCatchUp: edition?.collection?.catchUp ?? null,
    overdue, issues
  };
}
