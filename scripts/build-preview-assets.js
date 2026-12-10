/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/build-preview-assets.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

const root = process.cwd();
const source = path.join(root, "public");
const output = path.join(root, "dist", "preview-public");

const sandboxPortfolio = {
  account: {
    name: "Sandbox preview",
    exchange: "Nairobi Securities Exchange (NSE)",
    currency: "KES",
    cash: 0,
    cashAsOf: "",
    cashNote: "Synthetic staging data only."
  },
  assumptions: {
    exitFeePct: 1.6,
    withholdingTaxPct: 5,
    scenarioMonths: 6,
    includeDividends: true,
    shocks: { bear: {}, base: {}, bull: {} }
  },
  trades: [],
  unfilledOrders: [],
  unreconciled: [],
  openItems: [],
  appSnapshots: [],
  orderBook: { ticker: "", capturedAt: "", last: 0, bids: [], offers: [] }
};

async function markPreviewPage(file) {
  let html = await fs.readFile(file, "utf8");
  const style = `<style>
    .preview-environment {
      padding: 7px 12px;
      background: #17343b;
      color: #fff;
      font: 600 12px/1.4 system-ui, sans-serif;
      letter-spacing: .02em;
      text-align: center;
    }
  </style>`;
  const banner = '<div class="preview-environment" role="status">Sandbox preview only · synthetic data · no live trades</div>';
  if (!html.includes("</head>") || !html.includes("<body>")) {
    throw new Error("Expected page markup was not found; refusing to build an unmarked preview.");
  }
  html = html.replace("</head>", style + "\n</head>").replace("<body>", "<body>\n" + banner);
  await fs.writeFile(file, html, "utf8");
}

async function main() {
  await fs.rm(output, { recursive: true, force: true });
  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.cp(source, output, { recursive: true });

  await fs.writeFile(
    path.join(output, "data", "portfolio.json"),
    JSON.stringify(sandboxPortfolio, null, 2) + "\n",
    "utf8"
  );

  const sandboxPrices = {
    updated: "",
    source: "Sandbox preview · no account quotes loaded",
    fx: {},
    index: {},
    stocks: {},
    snapshots: [],
    watch: {}
  };
  await fs.writeFile(
    path.join(output, "data", "prices.json"),
    JSON.stringify(sandboxPrices, null, 2) + "\n",
    "utf8"
  );

  await Promise.all([
    markPreviewPage(path.join(output, "index.html")),
    markPreviewPage(path.join(output, "login.html"))
  ]);

  console.log("Created marked preview assets with an empty sandbox portfolio and no account quotes.");
}

main().catch((error) => {
  console.error("Preview asset build failed:", error.message);
  process.exitCode = 1;
});
