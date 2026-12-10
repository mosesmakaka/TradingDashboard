/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/logos.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import roster from "./logos/roster.json" with { type: "json" };
import artwork from "./logos/sources.json" with { type: "json" };

export function logoDirectory(origin) {
  const logos = Object.entries(roster.companies).map(([ticker, issuer]) => {
    const asset = artwork[ticker];
    return {
      ticker,
      issuer,
      status: asset ? "available" : "missing",
      url: asset ? new URL(`/v1/logos/${ticker}.png`, origin).href : null,
      source: asset ?? null
    };
  });
  return { asOf: roster.asOf, sources: roster.sources, aliases: roster.aliases, logos };
}

export async function serveLogo(ticker, db, request) {
  const canonical = Object.hasOwn(roster.aliases, ticker) ? roster.aliases[ticker] : ticker;
  if (!Object.hasOwn(artwork, canonical)) return null;
  const row = await db.prepare("SELECT png_base64, sha256 FROM logo_assets WHERE ticker = ?")
    .bind(canonical).first();
  if (!row) throw new Error("Logo asset unavailable");

  const etag = `"${row.sha256}"`;
  const headers = {
    "content-type": "image/png",
    "cache-control": "public, max-age=86400",
    "x-content-type-options": "nosniff",
    etag
  };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(
    request.method === "HEAD" ? null : Uint8Array.from(atob(row.png_base64), character => character.charCodeAt(0)),
    { headers }
  );
}
