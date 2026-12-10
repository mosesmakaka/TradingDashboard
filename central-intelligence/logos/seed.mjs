/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/logos/seed.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import artwork from "./sources.json" with { type: "json" };

const rows = Object.keys(artwork).map(ticker => {
  const png = readFileSync(new URL(`./artwork/${ticker}.png`, import.meta.url));
  return [ticker, png.toString("base64"), createHash("sha256").update(png).digest("hex")];
});

const upsert = "INSERT INTO logo_assets(ticker, png_base64, sha256) VALUES";
const conflict = "ON CONFLICT(ticker) DO UPDATE SET png_base64 = excluded.png_base64, sha256 = excluded.sha256";
if (process.argv.includes("--params")) {
  // D1 allows at most 100 parameters per statement. Keep each request small as well.
  const batches = [];
  for (let index = 0; index < rows.length; index += 5) {
    const batch = rows.slice(index, index + 5);
    batches.push({
      sql: `${upsert} ${batch.map(() => "(?, ?, ?)").join(", ")} ${conflict}`,
      params: batch.flat()
    });
  }
  process.stdout.write(JSON.stringify(batches));
} else {
  for (const row of rows) {
    // Registry symbols, Base64 and hex digests contain no quote characters.
    if (!/^[A-Z0-9.-]{1,12}$/.test(row[0])) throw new Error(`Invalid ticker ${row[0]}`);
    const values = row.map(value => `'${value}'`).join(", ");
    process.stdout.write(`${upsert} (${values}) ${conflict};\n`);
  }
}
