/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/ai.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * ai.js: optional "Ask Claude" backend.
 * The dashboard is fully useful without it (the analyst notes are rule-based). When available, this lets
 * you ask free-form questions about your own numbers. Two ways to connect, tried in this order:
 *   1. The local server (server.js) forwards the question to the Anthropic API using your own key.
 *   2. Inside a Claude artifact, the page can ask Claude directly through the sample capability.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  else { root.NSE = root.NSE || {}; root.NSE.ai = api; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SYSTEM = [
    "You are an analyst assistant inside a personal portfolio dashboard for a small retail investor trading on the Nairobi Securities Exchange through ZiiDi Trader.",
    "Use only the data provided in the context. Treat quote dates, provider timestamps, shared-cache timestamps, sources, and custom prices as authoritative provenance; never claim a snapshot is live or current unless its timestamp and source prove it. MansaAPI updates about every 30 minutes during market hours and is not tick-by-tick. If data is stale or missing, say so.",
    "Quote numbers exactly as given. Amounts are in Kenyan shillings (KSh) unless stated.",
    "Do not invent market events, technical patterns, professional consensus, or forecasts. Explain general financial concepts only as educational context and distinguish them from evidence in the portfolio data.",
    "Do not tell the user to buy or sell. Set out considerations, trade-offs, what to verify, and what would change the picture.",
    "Be plain and specific. Keep answers under 250 words, in short paragraphs or bullets. You are not a licensed financial adviser."
  ].join(" ");

  var QUICK = [
    "Summarise my portfolio risk in plain language.",
    "What would a 25% fall in my largest holding do to my account?",
    "Explain my fee drag and ways to reduce it.",
    "What should I double-check about the NBV receipt?",
    "What are the pros and cons of holding this much cash?"
  ];

  function buildContext(m) {
    var s = m.summary;
    var snap = m.snap || { date: m.asOf, label: "", source: "" };
    var ctx = {
      asOf: m.asOf, currency: "KES",
      priceSnapshot: {
        date: snap.date,
        providerTimestamp: snap.asOf || snap.timestamp || null,
        sharedCacheFetchedAt: snap.cachedAt || null,
        cacheWindowSeconds: snap.cacheTtlSeconds || null,
        label: snap.label,
        source: snap.source,
        manuallyEntered: !!snap.custom,
        olderQuotes: m.stale || []
      },
      account: { value: s.account, holdings: s.holdings, cash: s.cash, cashPct: s.cashPct },
      performance: { paid: s.cost, unrealizedPL: s.pl, unrealizedPLPct: s.plPct, plBeforeFees: s.plPre, feesPaid: s.fees, exitFeeAssumptionPct: s.exitFeePct, breakevenRisePct: s.breakevenPct },
      holdings: m.rows.map(function (r) {
        return { ticker: r.ticker, shares: r.shares, avgCost: r.avg, price: r.px, value: r.val, weightPct: r.weight, plPct: r.plPct, quoteDate: r.quoteDate };
      }),
      concentration: { top: m.conc.top ? m.conc.top.ticker : null, effectivePositions: m.conc.effective },
      scenarios: m.scenarioSummary || null,
      orderBookNote: m.impact ? { ticker: m.orderBook.ticker, sellAllAtMarketAvg: m.impact.avg, shortfallPct: m.impact.shortfallPct, bookCaptured: m.orderBook.capturedAt } : null,
      openItems: (m.unreconciled || []).map(function (u) { return u.ticker + " receipt for " + u.qty + " shares, KSh " + u.total + ", not in trade history"; }),
      analystNotes: (m.notes || []).slice(0, 8).map(function (x) { return x.title; })
    };
    return JSON.stringify(ctx);
  }

  function artifactSampler() {
    if (typeof window === "undefined" || !window.claude || typeof window.claude.use !== "function") { return Promise.resolve(null); }
    return window.claude.use("sample").catch(function () { return null; });
  }

  async function detect() {
    try {
      var res = await fetch("api/health", { cache: "no-store" });
      if (res.ok) {
        var h = await res.json();
        return {
          kind: "server", ai: !!h.ai, model: h.model || "", refresh: !!h.refresh,
          marketData: h.marketData || null,
          label: h.ai ? "Claude through your local server (" + (h.model || "model not set") + ")" : "Local server running, but no ANTHROPIC_API_KEY is set"
        };
      }
    } catch (e) { /* not served by server.js */ }
    var sampler = await artifactSampler();
    if (sampler) { return { kind: "artifact", ai: true, refresh: false, sampler: sampler, label: "Claude, asked from this page (you will be asked to allow it)" }; }
    return { kind: "none", ai: false, refresh: false, label: "Not connected. Start the local server with an API key to enable this." };
  }

  async function ask(backend, question, context, onText) {
    if (backend.kind === "server") {
      var res = await fetch("api/insights", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: question, context: context }) });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) { throw new Error(data.error || ("Request failed with status " + res.status)); }
      if (onText) { onText(data.text); }
      return data.text;
    }
    if (backend.kind === "artifact") {
      var input = SYSTEM + "\n\nPortfolio data (JSON):\n" + context + "\n\nQuestion: " + question;
      var out = await backend.sampler(input, { modelTier: "default", onText: function (t) { if (onText) { onText(t.text); } } });
      return out.text;
    }
    throw new Error("No Claude connection is available.");
  }

  return { SYSTEM: SYSTEM, QUICK: QUICK, buildContext: buildContext, detect: detect, ask: ask };
});
