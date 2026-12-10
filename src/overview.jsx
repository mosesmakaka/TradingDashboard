/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : src/overview.jsx
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";

const allocationColors = ["#51d2b1", "#f1c684", "#90bff5", "#d6a7e0", "#7f9599"];
const themeFor = value => value > 0 ? "up" : value < 0 ? "down" : "";

function Balance({ model, money, pct, dateLabel, currency }) {
  const s = model.summary;
  const shares = s.account > 0 && s.cash >= 0 ? s.holdings / s.account * 100 : null;
  const first = model.series[0];
  const since = model.series.length > 1 && first.value > 0
    ? pct((s.holdings / first.value - 1) * 100) + " since " + dateLabel(first.date) : "";
  return <article className="balance-card" aria-labelledby="balance-title">
    <header><h3 id="balance-title">Account value</h3><span className="unit-label">{currency}</span></header>
    <strong className="account-total num">{money(s.account)}</strong>
    <p className="value-date">Prices as of <time dateTime={model.asOf}>{dateLabel(model.asOf)}</time></p>
    {model.missingQuotes.length > 0 && <p className="quote-caution">Includes an estimated price for {model.missingQuotes.join(", ")}.</p>}
    {model.stale.length > 0 && <p className="quote-caution">Older quotes for {model.stale.join(", ")}.</p>}
    <div className="balance-foot">
      <dl><div><dt>Share holdings</dt><dd>{money(s.holdings)}</dd></div>
        <div><dt>Available cash</dt><dd>{money(s.cash)}</dd></div></dl>
      {shares !== null && <div className="split-track" aria-hidden="true"><i style={{width: shares + "%"}} /></div>}
      <p>{s.cost > 0 ? "Shares vs cost " + money(s.pl, {plus:true}) + " (" + pct(s.plPct) + ")" : "No recorded share cost"}{since && " · " + since}</p>
    </div>
  </article>;
}

function Breakdown({ model, money, inspect }) {
  const { summary, rows } = model;
  const positions = rows.slice(0,3).map(row => ({label:row.ticker, value:row.val, ticker:row.ticker}));
  if (rows.length > 3) positions.push({label:"Other holdings", value:rows.slice(3).reduce((sum,row) => sum + row.val,0)});
  positions.push({label:"Cash", value:summary.cash});
  const canWeight = summary.account > 0 && positions.every(item => item.value >= 0);
  let edge = 0;
  const segments = positions.map((item, i) => {
    const start = edge, weight = canWeight ? item.value / summary.account * 100 : 0;
    edge += weight;
    return {...item, weight, color:allocationColors[i], stop:allocationColors[i] + " " + start + "% " + edge + "%"};
  });
  return <article className="mix-card" aria-labelledby="mix-title">
    <header><h3 id="mix-title">Account mix</h3><a href="#allocation">Allocation</a></header>
    <div className="mix-body">
      <div className="mix-ring" aria-hidden="true" style={canWeight ? {backgroundImage:"conic-gradient(" + segments.map(item=>item.stop).join(",") + ")"} : undefined}>
        <div><b>{rows.length}</b><small>{rows.length === 1 ? "holding" : "holdings"}</small></div>
      </div>
      <ul>{segments.map(item=><li key={item.ticker ? "stock-"+item.ticker : item.label}>
        <i style={{backgroundColor:item.color}} aria-hidden="true" />
        {item.ticker ? <a href="#daily-comparison" aria-label={"Compare " + item.label + " prices"} onClick={()=>inspect(item.ticker)}>{item.label}</a> : <span>{item.label}</span>}
        <b>{canWeight ? item.weight.toFixed(1) + "%" : money(item.value)}</b>
      </li>)}</ul>
    </div>
  </article>;
}

function DateField({label, value, rows, onChange, dateLabel}) {
  return <label className="date-field">{label}<select value={value?.date || ""} onChange={e=>onChange(e.target.value)} disabled={!rows.length}>
    {!rows.length && <option value="">No dates</option>}
    {rows.map(row=><option key={row.date} value={row.date}>{dateLabel(row.date)}</option>)}
  </select></label>;
}

function Comparison({ dates, trades, money, pct, dateLabel, ticker, setTicker, currency }) {
  const [custom, setCustom] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [expanded, setExpanded] = useState(false);
  const tickers = useMemo(()=>Array.from(new Set(trades.map(t=>t.ticker))).sort(),[trades]);
  const instrument = tickers.includes(ticker) ? ticker : "";
  const rows = useMemo(()=>window.NSE.calc.dailyComparisons(trades, dates, instrument),[trades,dates,instrument]);
  const last = rows.at(-1);
  const end = (custom && rows.find(row=>row.date===toDate)) || last;
  const earlier = end ? rows.filter(row=>row.date<end.date) : [];
  const start = (custom && earlier.find(row=>row.date===fromDate)) || earlier.at(-1);
  const change = start?.value != null && end?.value != null ? end.value-start.value : null;
  const percent = change !== null && start.value > 0 ? 100*change/start.value : null;
  const history = rows.slice().reverse();
  function customize() {
    setFromDate(start?.date || "");
    setToDate(end?.date || "");
    setCustom(true);
  }
  return <article className="session-card" aria-labelledby="session-title">
    <header><h3 id="session-title">Daily changes</h3><label className="instrument-select"><span className="sr-only">Compare instrument</span>
      <select value={instrument} onChange={e=>setTicker(e.target.value)}><option value="">Share holdings</option>
        {tickers.map(symbol=><option key={symbol} value={symbol}>{symbol} · per share</option>)}
      </select></label></header>
    <div className="segmented" role="group" aria-label="Comparison period">
      <button type="button" aria-pressed={!custom} onClick={()=>setCustom(false)}>Latest session</button>
      <button type="button" aria-pressed={custom} disabled={rows.length<2} onClick={customize}>Choose dates</button>
    </div>
    {custom && rows.length>=2 && <div className="date-fields">
      <DateField label="From" rows={earlier} value={start} onChange={setFromDate} dateLabel={dateLabel}/>
      <DateField label="To" rows={rows.slice(1)} value={end} onChange={setToDate} dateLabel={dateLabel}/>
    </div>}
    <div className="comparison-result" aria-live="polite" aria-atomic="true">
      <span>{instrument ? instrument + " price per share" : "Share holdings"}{end ? " · " + dateLabel(end.date) : ""}</span>
      <strong className="num">{end?.value == null ? "—" : money(end.value)}</strong>
      {change !== null ? <p><b className={"movement " + themeFor(change)}>{money(change,{plus:true})}{percent !== null && " (" + pct(percent) + ")"}</b> since {dateLabel(start.date)}</p> :
        <p>{!instrument && !trades.length ? "Record a trade to compare your holdings." : !start ? "Two saved quote dates are needed for a comparison." : "A comparable quote is missing for one or both dates."}</p>}
    </div>
    {history.length > 0 && <div className="session-history">
      <table><caption className="sr-only">Saved dates and changes from the previous observation in {currency}</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Value</th><th scope="col">Change</th><th scope="col">%</th></tr></thead>
        <tbody>{(expanded ? history : history.slice(0,3)).map(row=><tr key={row.date}>
          <th scope="row">{dateLabel(row.date)}</th><td>{row.value == null ? "—" : money(row.value)}</td>
          <td className={themeFor(row.delta)}>{row.delta == null ? "—" : money(row.delta,{plus:true})}</td>
          <td className={themeFor(row.percent)}>{row.percent == null ? "—" : pct(row.percent)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {history.length>3 && <button type="button" className="history-toggle" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded ? "Show latest three" : "Show all " + rows.length + " dates"}</button>}
    <p className="session-note">{instrument ? "Uses the recorded price per share on each date." : "Includes buys and sells through each date. Excludes cash."}</p>
  </article>;
}

function Overview(props) {
  const [ticker,setTicker] = useState("");
  return <><div className="capital-grid"><Balance {...props}/><Breakdown {...props} inspect={setTicker}/></div>
    {createPortal(<Comparison {...props} ticker={ticker} setTicker={setTicker}/>, props.comparisonHost)}</>;
}

let root;
export function render(props) {
  root ||= createRoot(document.getElementById("overview-root"));
  root.render(<Overview {...props} comparisonHost={document.getElementById("daily-comparison")}/>);
}
