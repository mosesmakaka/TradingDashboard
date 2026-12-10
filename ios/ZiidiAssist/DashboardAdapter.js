/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DashboardAdapter.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
// Normalizes the authenticated dashboard payload for Swift. Accounting stays in calc.js.
function dashboardModel(portfolioJSON, pricesJSON) {
    const p = JSON.parse(portfolioJSON), prices = JSON.parse(pricesJSON);
    const c = NSE.calc, history = NSE.marketHistory;
    if (!Array.isArray(p.trades) || !Number.isFinite(p.account?.cash) || !Array.isArray(prices.snapshots))
        throw Error("The files must contain a dashboard portfolio and price history.");
    const quoted = history.snapshotsByDate(prices.snapshots, s => Object.keys(s.quotes || {}).length);
    const latest = quoted.at(-1) || history.snapshotsByDate(prices.snapshots).at(-1) || {quotes:{}};
    const market = history.snapshotsByDate(prices.snapshots, s =>
        ["MansaAPI Nairobi Securities Exchange","RapidAPI Nairobi Securities Exchange","Personal ledger"].includes(s.source));
    const {rows, realized} = c.buildPositions(p.trades, latest.quotes);
    const summary = c.summarize(rows, p.account.cash, p.assumptions || {});
    const fees = c.feeStats(p.trades);
    const stocks = prices.stocks || {}, watch = prices.watch || {};
    const symbols = new Set([...Object.keys(stocks),...Object.keys(watch),...Object.keys(latest.quotes || {}),...rows.map(r=>r.ticker)]);
    const instruments = [...symbols].sort().map(ticker=>{
        const ref = stocks[ticker] || watch[ticker] || {};
        const quote = latest.quotes?.[ticker];
        const hasQuote = Number.isFinite(quote?.price);
        return {ticker, name:ref.name || ticker, sector:ref.sector || "", price:hasQuote ? quote.price : watch[ticker]?.price,
            history:market.map(s => ({date:s.date, value:s.quotes?.[ticker]?.price ?? null})), date:hasQuote ? (quote.asOf || latest.date) : watch[ticker]?.asOf};
    });
    const dividends = latest.date ? c.dividendCalendar(rows,stocks,p.trades,latest.date,6,p.assumptions?.withholdingTaxPct ?? 5).upcoming : [];
    return JSON.stringify({fx: prices.fx?.kesPer || {}, fxDate: prices.fx?.asOf, summary,rows,realized,date:latest.date,source:latest.source,fees:fees.totalFees,
        trades:fees.rows.reverse(), instruments, daily:c.dailyComparisons(p.trades,market),
        statements:(p.mpesaImports || []).map(r=>({id:r.id,date:r.date,description:r.description,amountMinor:r.amountMinor,status:r.reconciliation?.status || "pending"})), dividends, waterfall:c.waterfall(rows,summary), openItems:p.openItems || []});
}
