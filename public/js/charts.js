/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/charts.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * charts.js: small SVG chart builders that return markup strings.
 * Colours come from CSS variables (see styles.css), so charts follow the light and dark themes.
 * Callers convert values into the display currency before drawing.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  else { root.NSE = root.NSE || {}; root.NSE.charts = api; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function n(v) { return Math.round(v * 100) / 100; }
  function nf(v, d) {
    return new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  }
  function niceTicks(min, max, count) {
    var span = (max - min) || 1, step0 = span / count;
    var mag = Math.pow(10, Math.floor(Math.log10(step0))), norm = step0 / mag;
    var step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    var lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step, t = [];
    for (var v = lo; v <= hi + step * 1e-6; v += step) { t.push(+v.toFixed(10)); }
    return t;
  }
  function decimalsFor(ticks) {
    var step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
    return step >= 1 ? 0 : (step >= 0.1 ? 1 : 2);
  }
  function wrap(w, h, aria, body) {
    return '<svg viewBox="0 0 ' + w + " " + h + '" width="100%" height="auto" role="group" aria-roledescription="chart" aria-label="' + esc(aria) + '">' + body + "</svg>";
  }
  function pointAttrs(label) {
    var text = String(label || "Data point");
    return ' class="chart-point" tabindex="0" focusable="true" role="img" aria-label="' + esc(text) + '"><title>' + esc(text) + "</title>";
  }
  function yAxis(ticks, m, W, Y, dec, fmt) {
    var g = "";
    ticks.forEach(function (t) {
      g += '<line class="gl" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + n(Y(t)) + '" y2="' + n(Y(t)) + '"/>';
      g += '<text class="yl" x="' + (m.l - 8) + '" y="' + n(Y(t) + 4) + '" text-anchor="end">' + esc(fmt ? fmt(t) : nf(t, dec)) + "</text>";
    });
    return g;
  }

  /* ---------- line / step / area ---------- */
  function line(o) {
    var W = o.w, H = o.h || 240, m = { l: o.ml || 54, r: o.mr || 18, t: 24, b: 30 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b, ys = [];
    o.series.forEach(function (s) { s.pts.forEach(function (p) { ys.push(p.y); }); });
    var lo = o.yMin !== undefined ? o.yMin : Math.min.apply(null, ys);
    var hi = o.yMax !== undefined ? o.yMax : Math.max.apply(null, ys);
    var ticks = niceTicks(lo, hi, o.yTicks || 4), y0 = ticks[0], y1 = ticks[ticks.length - 1];
    function X(x) { return m.l + (x - o.x0) / (o.x1 - o.x0) * pw; }
    function Y(y) { return m.t + ph - (y - y0) / (y1 - y0) * ph; }
    var g = yAxis(ticks, m, W, Y, decimalsFor(ticks), o.yFmt);
    (o.xTicks || []).forEach(function (t) {
      g += '<text class="xl" x="' + n(X(t.x)) + '" y="' + (H - 8) + '" text-anchor="' + (t.a || "middle") + '">' + esc(t.l) + "</text>";
    });
    if (o.band) {
      var A = o.series[o.band[0]].pts, B = o.series[o.band[1]].pts;
      var up = B.map(function (p) { return n(X(p.x)) + "," + n(Y(p.y)); });
      var dn = A.slice().reverse().map(function (p) { return n(X(p.x)) + "," + n(Y(p.y)); });
      g += '<polygon class="band" points="' + up.concat(dn).join(" ") + '"/>';
    }
    o.series.forEach(function (s) {
      var d = "";
      if (s.step) {
        s.pts.forEach(function (p, i) { d += (i === 0 ? "M" + n(X(p.x)) + "," + n(Y(p.y)) : "H" + n(X(p.x)) + "V" + n(Y(p.y))); });
        d += "H" + n(X(o.x1));
        if (s.area) { g += '<path d="' + d + "V" + n(Y(y0)) + "H" + n(X(s.pts[0].x)) + 'Z" style="fill:' + s.color + '" fill-opacity=".14" stroke="none"/>'; }
      } else {
        d = s.pts.map(function (p, i) { return (i ? "L" : "M") + n(X(p.x)) + "," + n(Y(p.y)); }).join("");
      }
      if (!s.hidden) {
        g += '<path class="chart-line' + (s.dash ? " chart-line-dashed" : "") + '" pathLength="1" d="' + d + '" fill="none" style="stroke:' + s.color + '" stroke-width="' + (s.w || 2.4) + '"' + (s.dash ? ' stroke-dasharray="5 4"' : "") + ' stroke-linejoin="round" stroke-linecap="round"/>';
      }
      if (s.dots) {
        s.pts.forEach(function (p) {
          g += '<circle cx="' + n(X(p.x)) + '" cy="' + n(Y(p.y)) + '" r="4.2" style="fill:var(--surface);stroke:' + s.color + '" stroke-width="2"' + pointAttrs(p.t || (p.l || "Data point") + ": " + nf(p.y, 2)) + "</circle>";
          if (p.l) { g += '<text class="pl" x="' + n(X(p.x)) + '" y="' + n(Y(p.y) - 10) + '" text-anchor="' + (p.a || "middle") + '">' + esc(p.l) + "</text>"; }
        });
      }
    });
    (o.notes || []).forEach(function (t) {
      g += '<text class="note" x="' + n(X(t.x) + (t.dx || 0)) + '" y="' + n(Y(t.y) + (t.dy || 0)) + '" text-anchor="' + (t.a || "middle") + '">' + esc(t.t) + "</text>";
    });
    return wrap(W, H, o.aria, g);
  }

  /* ---------- waterfall (bridge) ---------- */
  function waterfall(o) {
    var W = o.w, H = o.h || 270, m = { l: 58, r: 12, t: 28, b: 34 }, steps = o.steps;
    var vals = [0];
    steps.forEach(function (s) { vals.push(s.start, s.end); });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = (hi - lo) * 0.12 || 1;
    var ticks = niceTicks(lo - pad * 0.3, hi + pad, 4), y0 = ticks[0], y1 = ticks[ticks.length - 1];
    var pw = W - m.l - m.r, ph = H - m.t - m.b, bw = pw / steps.length, barW = Math.min(46, bw * 0.62);
    function Y(y) { return m.t + ph - (y - y0) / (y1 - y0) * ph; }
    var g = yAxis(ticks, m, W, Y, decimalsFor(ticks), o.yFmt);
    g += '<line class="zero" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + n(Y(0)) + '" y2="' + n(Y(0)) + '"/>';
    steps.forEach(function (s, i) {
      var x = m.l + bw * i + (bw - barW) / 2, top = Math.max(s.start, s.end), bot = Math.min(s.start, s.end);
      var yTop = Y(top), h = Math.max(1.5, Y(bot) - Y(top));
      var color = s.kind === "total" ? "var(--ink)" : (s.kind === "fees" ? "var(--gold)" : (s.value >= 0 ? "var(--green)" : "var(--red)"));
      g += '<rect class="chart-bar" x="' + n(x) + '" y="' + n(yTop) + '" width="' + n(barW) + '" height="' + n(h) + '" rx="2" style="fill:' + color + '"' + pointAttrs(s.label + ": " + o.fmt(s.value)) + "</rect>";
      if (i < steps.length - 1) {
        var ny = Y(s.end);
        g += '<line class="conn" x1="' + n(x + barW) + '" x2="' + n(m.l + bw * (i + 1) + (bw - barW) / 2) + '" y1="' + n(ny) + '" y2="' + n(ny) + '"/>';
      }
      var above = s.value >= 0 || s.kind === "total" && s.end >= 0;
      g += '<text class="pl" x="' + n(x + barW / 2) + '" y="' + n(above ? yTop - 6 : yTop + h + 14) + '" text-anchor="middle">' + esc(o.fmt(s.value)) + "</text>";
      g += '<text class="xl" x="' + n(x + barW / 2) + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(s.label) + "</text>";
    });
    return wrap(W, H, o.aria, g);
  }

  /* ---------- donut ---------- */
  function donut(o) {
    var S = o.size || 220, cx = S / 2, cy = S / 2, R = S / 2 - 4, r = R * 0.7;
    var total = o.slices.reduce(function (s, x) { return s + x.value; }, 0), a = -Math.PI / 2, g = "";
    function pt(rad, ang) { return n(cx + rad * Math.cos(ang)) + "," + n(cy + rad * Math.sin(ang)); }
    o.slices.forEach(function (s) {
      if (!(s.value > 0) || !total) { return; }
      var sweep = s.value / total * Math.PI * 2, d;
      if (sweep >= Math.PI * 2 - 1e-6) {
        d = "M" + pt(R, a) + "A" + R + "," + R + " 0 1 1 " + pt(R, a + Math.PI) + "A" + R + "," + R + " 0 1 1 " + pt(R, a) + "M" + pt(r, a) + "A" + r + "," + r + " 0 1 0 " + pt(r, a + Math.PI) + "A" + r + "," + r + " 0 1 0 " + pt(r, a) + "Z";
      } else {
        var gap = Math.min(0.025, sweep / 4), a0 = a + gap, a1 = a + sweep - gap, large = (a1 - a0) > Math.PI ? 1 : 0;
        d = "M" + pt(R, a0) + "A" + R + "," + R + " 0 " + large + " 1 " + pt(R, a1) + "L" + pt(r, a1) + "A" + r + "," + r + " 0 " + large + " 0 " + pt(r, a0) + "Z";
      }
      g += '<path class="chart-slice" d="' + d + '" fill-rule="evenodd" style="fill:' + s.color + '"' + pointAttrs(s.label + ": " + (s.tip || nf(s.value / total * 100, 1) + "%")) + "</path>";
      a += sweep;
    });
    var c = o.center || [];
    if (c[0]) { g += '<text class="dc1" x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle">' + esc(c[0]) + "</text>"; }
    if (c[1]) { g += '<text class="dc2" x="' + cx + '" y="' + (cy + 17) + '" text-anchor="middle">' + esc(c[1]) + "</text>"; }
    return wrap(S, S, o.aria, g);
  }

  /* ---------- order-book depth (bids) ---------- */
  function depth(o) {
    var W = o.w, H = o.h || 250, m = { l: 48, r: 16, t: 26, b: 34 }, lv = o.levels;
    var minP = lv[lv.length - 1].price, maxP = Math.max(o.ref || lv[0].price, lv[0].price);
    var x0 = minP - (maxP - minP) * 0.05, x1 = maxP + (maxP - minP) * 0.08;
    var yMax = o.yMax || Math.max(o.mine * 2, lv[0].cum * 2, 20);
    var ticks = niceTicks(0, yMax, 4), y1 = ticks[ticks.length - 1];
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    function X(x) { return m.l + (x - x0) / (x1 - x0) * pw; }
    function Y(y) { return m.t + ph - Math.min(y, y1) / y1 * ph; }
    var g = yAxis(ticks, m, W, Y, 0, null), d = "M" + n(X(lv[0].price)) + "," + n(Y(0)), prev = 0;
    lv.forEach(function (l, i) {
      d += "L" + n(X(l.price)) + "," + n(Y(prev)) + "L" + n(X(l.price)) + "," + n(Y(l.cum));
      prev = l.cum;
      if (i === lv.length - 1) { d += "L" + n(X(x0)) + "," + n(Y(l.cum)); }
    });
    g += '<path d="' + d + "L" + n(X(x0)) + "," + n(Y(0)) + 'Z" style="fill:var(--blue)" fill-opacity=".16" stroke="none"/>';
    g += '<path class="chart-line" pathLength="1" d="' + d + '" fill="none" style="stroke:var(--blue)" stroke-width="2.2" stroke-linejoin="round"/>';
    var lastLabelX = -1e9;
    lv.forEach(function (l) {
      g += '<circle cx="' + n(X(l.price)) + '" cy="' + n(Y(l.cum)) + '" r="3.6" style="fill:var(--surface);stroke:var(--blue)" stroke-width="2"' + pointAttrs(nf(l.qty, 0) + " shares at " + nf(l.price, 2) + " (" + nf(l.cum, 0) + " cumulative)") + "</circle>";
      if (Math.abs(X(l.price) - lastLabelX) >= 40) {
        g += '<text class="xl" x="' + n(X(l.price)) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(nf(l.price, l.price % 1 ? 2 : 0)) + "</text>";
        lastLabelX = X(l.price);
      }
    });
    if (o.mine) {
      g += '<line class="mine" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + n(Y(o.mine)) + '" y2="' + n(Y(o.mine)) + '"/>';
      g += '<text class="note" x="' + n(o.ref ? X(o.ref) - 6 : W - m.r) + '" y="' + n(Y(o.mine) - 6) + '" text-anchor="end">' + esc(o.mineLabel || "Your shares") + "</text>";
    }
    if (o.ref) {
      g += '<line class="mine" x1="' + n(X(o.ref)) + '" x2="' + n(X(o.ref)) + '" y1="' + m.t + '" y2="' + (m.t + ph) + '"/>';
      g += '<text class="note" x="' + n(X(o.ref)) + '" y="' + (m.t - 8) + '" text-anchor="end">' + esc(o.refLabel || "Quote") + "</text>";
    }
    var last = lv[lv.length - 1];
    if (last.cum > y1) {
      g += '<text class="note" x="' + (m.l + 34) + '" y="' + (m.t + 14) + '" text-anchor="start">' + esc(nf(last.cum, 0) + " shares by " + nf(last.price, 2) + " (off the chart)") + "</text>";
    }
    return wrap(W, H, o.aria, g);
  }

  /* ---------- scatter ---------- */
  function scatter(o) {
    var W = o.w, H = o.h || 250, m = { l: 48, r: 18, t: 20, b: 40 }, pts = o.points;
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var xt = niceTicks(Math.min(0, Math.min.apply(null, xs)), Math.max.apply(null, xs), 4), yt = niceTicks(0, Math.max.apply(null, ys) * 1.15, 4);
    var xa = xt[0], xb = xt[xt.length - 1], ya = yt[0], yb = yt[yt.length - 1], pw = W - m.l - m.r, ph = H - m.t - m.b;
    function X(x) { return m.l + (x - xa) / (xb - xa) * pw; }
    function Y(y) { return m.t + ph - (y - ya) / (yb - ya) * ph; }
    var g = yAxis(yt, m, W, Y, decimalsFor(yt), o.yFmt);
    xt.forEach(function (t) { g += '<text class="xl" x="' + n(X(t)) + '" y="' + (H - 18) + '" text-anchor="middle">' + esc(o.xFmt ? o.xFmt(t) : nf(t, 0)) + "</text>"; });
    if (o.xLabel) { g += '<text class="xl" x="' + (m.l + pw / 2) + '" y="' + (H - 3) + '" text-anchor="middle">' + esc(o.xLabel) + "</text>"; }
    (o.lines || []).forEach(function (l) {
      g += '<line class="mine" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + n(Y(l.y)) + '" y2="' + n(Y(l.y)) + '"/>';
      g += '<text class="note" x="' + (m.l + 6) + '" y="' + n(Y(l.y) - 6) + '" text-anchor="start">' + esc(l.label) + "</text>";
    });
    pts.forEach(function (p) {
      g += '<circle class="chart-dot" cx="' + n(X(p.x)) + '" cy="' + n(Y(p.y)) + '" r="' + (p.r || 6) + '" style="fill:' + (p.color || "var(--green)") + '" fill-opacity=".85"' + pointAttrs(p.t || "Data point: " + nf(p.x, 2) + ", " + nf(p.y, 2)) + "</circle>";
    });
    var placed = [];
    pts.slice().sort(function (a, b) { return a.x - b.x; }).forEach(function (p) {
      if (!p.label) { return; }
      var w = p.label.length * 6.8 + 6, px = Math.max(m.l + w / 2, Math.min(W - m.r - w / 2, X(p.x))), py = Y(p.y);
      var tries = [py - 11, py + 19, py - 27, py + 35];
      for (var i = 0; i < tries.length; i++) {
        var cy = tries[i], box = { x0: px - w / 2, x1: px + w / 2, y0: cy - 11, y1: cy + 3 };
        if (cy < 10 || cy > H - m.b - 2) { continue; }
        var hit = placed.some(function (b) { return !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1); });
        if (!hit) { placed.push(box); g += '<text class="pl" x="' + n(px) + '" y="' + n(cy) + '" text-anchor="middle">' + esc(p.label) + "</text>"; break; }
      }
    });
    return wrap(W, H, o.aria, g);
  }

  /* ---------- vertical columns ---------- */
  function columns(o) {
    var W = o.w, H = o.h || 240, m = { l: 44, r: 12, t: 26, b: 44 }, items = o.items;
    var mx = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([o.line ? o.line.value : 0]));
    var ticks = niceTicks(0, mx * 1.15, 4), y1 = ticks[ticks.length - 1];
    var pw = W - m.l - m.r, ph = H - m.t - m.b, bw = pw / items.length, barW = Math.min(40, bw * 0.62);
    function Y(y) { return m.t + ph - y / y1 * ph; }
    var g = yAxis(ticks, m, W, Y, decimalsFor(ticks), o.yFmt);
    items.forEach(function (it, i) {
      var x = m.l + bw * i + (bw - barW) / 2, h = Math.max(1.5, Y(0) - Y(it.value));
      g += '<rect class="chart-bar" x="' + n(x) + '" y="' + n(Y(it.value)) + '" width="' + n(barW) + '" height="' + n(h) + '" rx="2" style="fill:' + (it.color || "var(--green)") + '"' + pointAttrs(it.tip || it.l1 + ": " + nf(it.value, 2)) + "</rect>";
      g += '<text class="pl" x="' + n(x + barW / 2) + '" y="' + n(Y(it.value) - 6) + '" text-anchor="middle">' + esc(o.valFmt ? o.valFmt(it.value) : nf(it.value, 1)) + "</text>";
      g += '<text class="xl" x="' + n(x + barW / 2) + '" y="' + (H - 24) + '" text-anchor="middle">' + esc(it.l1) + "</text>";
      if (it.l2) { g += '<text class="xl" x="' + n(x + barW / 2) + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(it.l2) + "</text>"; }
    });
    if (o.line) {
      g += '<line class="mine" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + n(Y(o.line.value)) + '" y2="' + n(Y(o.line.value)) + '"/>';
      if (o.line.label) { g += '<text class="note" x="' + (W - m.r) + '" y="' + n(Y(o.line.value) - 6) + '" text-anchor="end">' + esc(o.line.label) + "</text>"; }
    }
    return wrap(W, H, o.aria, g);
  }

  return { line: line, waterfall: waterfall, donut: donut, depth: depth, scatter: scatter, columns: columns, niceTicks: niceTicks, esc: esc };
});
