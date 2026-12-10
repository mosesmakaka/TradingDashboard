#!/usr/bin/env node
/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/build-standalone.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * build-standalone.js: bundles the dashboard into ONE html file (dist/standalone.html) with the CSS,
 * scripts and your data inlined. That file opens by double-click, works offline (apart from the web
 * fonts, which fall back to system fonts), and is what gets published as a Claude artifact.
 * Usage: npm run build
 */
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const pub = path.join(root, "public");
const read = (p) => fs.readFileSync(path.join(pub, p), "utf8");

function safeScript(js) { return js.replace(/<\/script/gi, "<\\/script"); }
function safeJson(obj) { return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029"); }

function projectNotice(file) {
  return `<!--
  ZIIDIASSIST-PROJECT-NOTICE-START
  ZIIDIASSIST  |  TRADINGDASHBOARD
  Repository : https://github.com/mosesmakaka/TradingDashboard
  Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
  File       : ${file}
  License    : Proprietary; see /LICENSE. This banner grants no license.
  Scope      : Original expression/design/code; third-party terms remain.
               Architecture, methods, algorithms, and functional logic
               are covered only where applicable law grants protection.
  ZIIDIASSIST-PROJECT-NOTICE-END
-->`;
}

function build() {
  let html = read("index.html");
  html = html.replace(/<!--\s*ZIIDIASSIST-PROJECT-NOTICE-START[\s\S]*?ZIIDIASSIST-PROJECT-NOTICE-END\s*-->\s*/i, "");
  html = html.replace(/(<head(?:\s[^>]*)?>)/i, `$1\n${projectNotice("dist/standalone.html")}`);
  html = html.replace(/<!--\s*ZIIDIASSIST-PROJECT-NOTICE-START[\s\S]*?ZIIDIASSIST-PROJECT-NOTICE-END\s*-->\s*/i, "");
  html = html.replace(/(<head(?:\s[^>]*)?>)/i, `$1\n${projectNotice("dist/standalone.html")}`);
  html = html.replace(/<link rel="stylesheet" href="css\/styles\.css">\s*<link rel="stylesheet" href="css\/design-tokens\.css">\s*<link rel="stylesheet" href="css\/product-shell\.css">\s*<link rel="stylesheet" href="css\/dashboard-redesign\.css(?:\?[^"]*)?">/, () => "<style>\n" + read("css/styles.css") + "\n" + read("css/design-tokens.css") + "\n" + read("css/product-shell.css") + "\n" + read("css/dashboard-redesign.css") + "\n</style>");
  const data = { portfolio: JSON.parse(read("data/portfolio.json")), prices: JSON.parse(read("data/prices.json")) };
  html = html.replace(/<script src="js\/calc\.js"><\/script>/, () => {
    return '<script type="application/json" id="inline-data">' + safeJson(data) + '</script>\n<script>\n' + safeScript(read("js/calc.js")) + "\n</script>";
  });
  html = html.replace(/<script src="(js\/[^"]+)"><\/script>/g, (m, src) => {
    if (src === "js/calc.js") { return ""; }
    return "<script>\n" + safeScript(read(src)) + "\n</script>";
  });
  if (!html.includes('id="inline-data"')) { throw new Error("Could not place the inline data block."); }
  return html;
}

if (require.main === module) {
  const out = path.join(root, "dist", "standalone.html");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const html = build();
  fs.writeFileSync(out, html);
  console.log("Wrote " + path.relative(root, out) + " (" + Math.round(html.length / 1024) + " KB)");
}

module.exports = { build };
