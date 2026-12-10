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
    const normalizedQuotes = {};
    for (const [ticker, q] of Object.entries(latest.quotes || {})) {
        if (!q || typeof q !== "object") continue;
        const copy = Object.assign({}, q);
        if (Number.isFinite(copy.price) && copy.price > 0) {
            if (!Number.isFinite(copy.change) && Number.isFinite(copy.changePct) && copy.changePct > -100) {
                copy.change = copy.price - copy.price / (1 + copy.changePct / 100);
            } else if (Number.isFinite(copy.change) && !Number.isFinite(copy.changePct) && (copy.price - copy.change) > 0) {
                copy.changePct = copy.change / (copy.price - copy.change) * 100;
            }
        }
        normalizedQuotes[ticker] = copy;
    }
    const market = history.snapshotsByDate(prices.snapshots, s =>
        ["MansaAPI Nairobi Securities Exchange","RapidAPI Nairobi Securities Exchange","Personal ledger","Synthetic demonstration quotes"].includes(s.source));
    const {rows, realized} = c.buildPositions(p.trades, normalizedQuotes);
    const summary = c.summarize(rows, p.account.cash, p.assumptions || {});
    const dayChange = c.dayChange(rows);
    const fees = c.feeStats(p.trades);
    const stocks = prices.stocks || {}, watch = prices.watch || {};
    const symbols = new Set([...Object.keys(stocks),...Object.keys(watch),...Object.keys(normalizedQuotes),...rows.map(r=>r.ticker)]);
    const instruments = [...symbols].sort().map(ticker=>{
        const ref = stocks[ticker] || watch[ticker] || {};
        const quote = normalizedQuotes[ticker];
        const hasQuote = Number.isFinite(quote?.price);
        return {ticker, name:ref.name || ticker, sector:ref.sector || "", price:hasQuote ? quote.price : watch[ticker]?.price,
            change: hasQuote && Number.isFinite(quote.change) ? quote.change : null,
            changePct: hasQuote && Number.isFinite(quote.changePct) ? quote.changePct : null,
            history:market.map(s => ({date:s.date, value:s.quotes?.[ticker]?.price ?? null})), date:hasQuote ? (quote.asOf || latest.date) : watch[ticker]?.asOf};
    });
    const dividends = latest.date ? c.dividendCalendar(rows,stocks,p.trades,latest.date,6,p.assumptions?.withholdingTaxPct ?? 5).upcoming : [];
    const reference = [...symbols].map(ticker => {
        const {lo52, hi52, chg6m} = stocks[ticker] || {};
        return {ticker, lo52, hi52, chg6m};
    });
    const pastDividends = Object.entries(stocks).flatMap(([ticker, stock]) =>
        (Array.isArray(stock?.dividends) ? stock.dividends.filter(Boolean) : []).map(({ex, pay, amount}) => ({ticker, ex, pay, amount})));
    const book = p.orderBook || {};
    const depth = ["bids", "offers"].flatMap(side => (Array.isArray(book[side]) ? book[side] : []).filter(Array.isArray).map(level =>
        ({ticker: book.ticker, capturedAt: book.capturedAt, side, price: level[0], qty: level[1]})));
    const localEvidence = {dayChange: c.dayChange(rows), reference, pastDividends, depth, marketIndex: prices.index, assumptions: p.assumptions,
        unfilled: p.unfilledOrders, unreconciled: p.unreconciled, appSnapshots: p.appSnapshots};
    const alphaRadar = history.radar(prices.snapshots, stocks);
    return JSON.stringify({alphaRadar, localEvidence, fx: prices.fx?.kesPer || {}, fxDate: prices.fx?.asOf, summary, dayChange, rows,realized,date:latest.date,source:latest.source,fees:fees.totalFees,
        trades:fees.rows.reverse(), instruments, daily:c.dailyComparisons(p.trades,market),
        statements:(p.mpesaImports || []).map(r=>({id:r.id,date:r.date,description:r.description,amountMinor:r.amountMinor,status:r.reconciliation?.status || "pending"})), dividends, waterfall:c.waterfall(rows,summary), openItems:p.openItems || []});
}
