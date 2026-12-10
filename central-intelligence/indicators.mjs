/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/indicators.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { boundedText } from "./sources.mjs";

const url = "https://www.centralbank.go.ke/new-rates/";
export const emptyIndicators = { source: "Central Bank of Kenya", url, status: "unavailable", checkedAt: null, readings: [] };
const fx = new Map([["US DOLLAR", "USD"], ["STG POUND", "GBP"], ["EURO", "EUR"]]);
const rates = new Map([
  ["Central Bank Rate", ["cbr", "Central bank rate"]],
  ["KESONIA", ["kesonia", "Overnight interbank rate"]],
  ["91-Day T-Bill", ["bill91", "91-day Treasury bill"]],
  ["Inflation Rate", ["inflation", "Inflation"]]
]);
const months = "January February March April May June July August September October November December".split(" ");

function referenceDate(raw, today, monthly) {
  if (monthly) {
    const match = /^([A-Za-z]+),\s*(20\d\d)$/.exec(raw);
    const month = match && months.indexOf(match[1]) + 1;
    if (!month) return null;
    const period = match[2] + "-" + String(month).padStart(2, "0");
    return period <= today.slice(0, 7) ? period : null;
  }
  const match = /^(\d{2})[/-](\d{2})[/-](20\d\d)$/.exec(raw);
  if (!match) return null;
  const day = [match[3], match[2], match[1]].join("-");
  const epoch = Date.parse(day);
  return day <= today && Number.isFinite(epoch) && new Date(epoch).toISOString().startsWith(day) ? day : null;
}

export function parseIndicators(html, checkedAt) {
  const today = new Date(Date.parse(checkedAt) + 3 * 3600_000).toISOString().slice(0, 10);
  const found = [];
  for (const [, body] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)) {
    const rows = Array.from(body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi), ([, row]) =>
      Array.from(row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi), ([, cell]) =>
        cell.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim()));
    const header = rows[0]?.[0];
    if (header !== "Daily KES Exchange Rates" && header !== "Key Rates") continue;
    const posted = rows.find(row => row[0]?.startsWith("Posted On:"))?.[0].slice(10).trim() ?? "";
    for (const [label, raw, period] of rows.slice(1)) {
      const currency = header === "Daily KES Exchange Rates" && fx.get(label);
      const policy = header === "Key Rates" && rates.get(label);
      if (!(currency || policy) || !(currency ? /^\d+(?:\.\d+)?$/ : /^-?\d+(?:\.\d+)?%$/).test(raw ?? "")) continue;
      const id = currency || policy[0];
      const date = referenceDate(currency ? posted : period ?? "", today, id === "inflation");
      const value = Number(raw.replace("%", ""));
      if (!date || !Number.isFinite(value) || (currency && value <= 0) || found.some(item => item.id === id)) continue;
      found.push({ id, label: currency || policy[1], unit: currency ? "KES per " + currency : "percent", date, value });
    }
  }
  return found;
}

export async function collectIndicators(previous, fetcher, checkedAt) {
  const prior = previous?.readings ?? [];
  try {
    let observations = [];
    let sourceURL = url;
    for (const page of [url, "https://www.centralbank.go.ke/monetary-policy/"]) {
      try {
        const response = await fetcher(page, { redirect: "error", signal: AbortSignal.timeout(10000),
          headers: { accept: "text/html", "user-agent": "ZiidiCentral/1.0" } });
        if (!response.ok) { await response.body?.cancel(); continue; }
        observations = parseIndicators(await boundedText(response, 320_000), checkedAt);
        if (observations.length) { sourceURL = page; break; }
      } catch { /* A second official table is available during upstream failures. */ }
    }
    if (!observations.length) throw Error("No dated rate observations");
    const readings = observations.map(item => {
      const old = prior.find(row => row.id === item.id);
      if (old && item.date < old.date) return { ...old, retained: true };
      const points = new Map((old?.history ?? []).map(row => [row.date, row.value]));
      points.set(item.date, item.value);
      const history = Array.from(points, ([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
      const last = history.at(-2);
      const change = last ? (item.value - last.value) * (item.unit === "percent" ? 100 : 1) : null;
      return { ...item, sourceURL, retained: false, history, priorDate: last?.date ?? null,
        change: change == null ? null : Number(change.toFixed(4)) };
    });
    for (const row of prior) {
      if (!observations.some(item => item.id === row.id)) readings.push({ ...row, retained: true });
    }
    return { ...emptyIndicators, url: sourceURL, status: readings.every(row => row.retained) ? "retained" : "indexed", checkedAt, readings };
  } catch {
    return { ...emptyIndicators, url: previous?.url ?? url, status: prior.length ? "retained" : "unavailable", checkedAt,
      readings: prior.map(row => ({ ...row, retained: true })) };
  }
}

const indicatorTerms = [
  ["USD", /\b(?:usd|us dollars?|dollars?)\b/i], ["EUR", /\b(?:eur|euros?)\b/i],
  ["GBP", /\b(?:gbp|sterling|pounds?)\b/i], ["inflation", /\b(?:cpi|inflation)\b/i],
  ["cbr", /\b(?:cbr|central bank rate|policy rate)\b/i], ["kesonia", /\b(?:kesonia|overnight interbank rate)\b/i],
  ["bill91", /\b91[ -]day\b/i]
];

export function answerIndicators(indicators, question, asOf) {
  if (/\b(?:why|impact|effect|affect|cause|could|should|recommend|forecast|predict|will|next|convert|average)\b/i.test(question)) return null;
  const wanted = indicatorTerms.filter(([, pattern]) => pattern.test(question)).map(([id]) => id);
  if (!wanted.length || !indicators?.readings?.length) return null;
  const periods = question.match(/\b20\d\d(?:-\d\d(?:-\d\d)?)?\b/g) ?? [];
  const values = indicators.readings.flatMap(row => {
    if (!wanted.includes(row.id)) return [];
    const points = row.history?.length ? row.history : [row];
    const matches = periods.length ? points.filter(point => periods.some(period => point.date.startsWith(period))) : [row];
    return matches.slice(-3).map(point => ({ row, point }));
  });
  if (!values.length) return null;
  const text = values.map(({ row, point }) => row.label + " · " + point.value +
    (row.unit === "percent" ? "%" : " " + row.unit) + " · " + point.date +
    (row.retained || indicators.status === "retained" ? " (last saved)" : ""));
  const missing = wanted.filter(id => !values.some(({row}) => row.id === id));
  if (missing.length) text.push("No matching dated observation for " + missing.join(", ") + ".");
  return { asOf, status: "sourced", text: text.join("\n"), citations: [{
    source: indicators.source, url: indicators.url, title: "CBK exchange rates and key rates", evidenceType: "official release",
    observedAt: indicators.checkedAt, dateBasis: "collection time", sourceStatus: indicators.status, excerpt: text.join(" · ")
  }] };
}
