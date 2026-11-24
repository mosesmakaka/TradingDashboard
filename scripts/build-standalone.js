#!/usr/bin/env node
/*
 * build-standalone.js: bundles the dashboard into ONE html file (dist/standalone.html) with the CSS,
 * scripts, fonts and portfolio data inlined for offline use.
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

function build({ demo = false } = {}) {
  let html = read("index.html");
  html = html.replace(/<link rel="stylesheet" href="(css\/[^"?]+)(?:\?[^"]*)?">/g, (_, file) => {
    const css = read(file).replace(/url\("..\/fonts\/dm-sans-latin.woff2"\)/g, () => {
      const font = fs.readFileSync(path.join(pub, "fonts/dm-sans-latin.woff2")).toString("base64");
      return 'url("data:font/woff2;base64,' + font + '")';
    });
    return "<style>\n" + css + "\n</style>";
  });
  const data = demo
    ? {
        portfolio: JSON.parse(read("../ios/ZiidiAssist/SamplePortfolio.json")),
        prices: JSON.parse(read("../ios/ZiidiAssist/SamplePrices.json"))
      }
    : { portfolio: JSON.parse(read("data/portfolio.json")), prices: JSON.parse(read("data/prices.json")) };
  if (demo) {
    html = html.replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n/g, "")
      .replace("<body>", '<body data-demo="true">')
      .replace("<title>Ziidi Assist · NSE portfolio dashboard</title>", "<title>Ziidi Assist · Sample portfolio</title>")
      .replace("<h1>Portfolio overview</h1>", "<h1>Sample portfolio</h1><p>Explore Ziidi Assist using fictional holdings and prices.</p>");
  }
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
  const demo = process.argv.includes("--demo");
  const out = path.join(root, "dist", demo ? "demo.html" : "standalone.html");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const html = build({ demo });
  fs.writeFileSync(out, html);
  console.log("Wrote " + path.relative(root, out) + " (" + Math.round(html.length / 1024) + " KB)");
}

module.exports = { build };
