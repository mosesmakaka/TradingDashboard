/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-logos.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import worker from "../central-intelligence/worker.mjs";
import roster from "../central-intelligence/logos/roster.json" with { type: "json" };
import sources from "../central-intelligence/logos/sources.json" with { type: "json" };

const origin = "https://central.example";
const folder = new URL("../central-intelligence/logos/artwork/", import.meta.url);
const pngMagic = "89504e470d0a1a0a";

test("every NSE company in the pinned roster has attributed PNG artwork", async () => {
  const response = await worker.fetch(new Request(origin + "/v1/logos"), {});
  assert.equal(response.status, 200);
  const directory = await response.json();
  const tickers = Object.keys(roster.companies).sort();
  assert.deepEqual(directory.logos.map(logo => logo.ticker).sort(), tickers);
  assert.deepEqual(Object.keys(sources).sort(), tickers);
  assert.deepEqual(readdirSync(folder).sort(), tickers.map(ticker => ticker + ".png"));
  for (const logo of directory.logos) {
    assert.equal(logo.status, "available", logo.ticker);
    assert.equal(logo.url, origin + "/v1/logos/" + logo.ticker + ".png");
    assert.match(logo.source.page, /^https:\/\//);
    assert.match(logo.source.asset, /^https:\/\//);
    const png = readFileSync(new URL(logo.ticker + ".png", folder));
    assert.equal(png.subarray(0, 8).toString("hex"), pngMagic, logo.ticker);
    assert.ok(png.readUInt32BE(16) >= 25 && png.readUInt32BE(20) >= 14, logo.ticker);
  }
});

test("logo GET, HEAD and conditional GET resolve the alias to the same bytes", async () => {
  const png = readFileSync(new URL("HFCK.png", folder));
  const sha256 = createHash("sha256").update(png).digest("hex");
  const env = {
    DB: { prepare: () => ({
      bind: ticker => ({ first: async () => {
        assert.equal(ticker, "HFCK");
        return { png_base64: png.toString("base64"), sha256 };
      } })
    }) }
  };
  const url = origin + "/v1/logos/HFCB.png";
  const first = await worker.fetch(new Request(url), env);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await first.arrayBuffer()), png);
  const head = await worker.fetch(new Request(url, { method: "HEAD" }), env);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("etag"), first.headers.get("etag"));
  assert.equal(await head.text(), "");
  const cached = await worker.fetch(new Request(url, {
    headers: { "if-none-match": first.headers.get("etag") }
  }), env);
  assert.equal(cached.status, 304);
  assert.equal((await worker.fetch(new Request(origin + "/v1/logos/UNKNOWN.png"), {})).status, 404);
});

test("previously stored editions expose the logo directory without reindexing", async () => {
  const previousEdition = { checkedAt: "2026-11-24T00:00:00Z", companies: [] };
  const env = { DB: { prepare: () => ({ bind: () => ({
    first: async () => ({ value: JSON.stringify(previousEdition) })
  }) }) } };
  const response = await worker.fetch(new Request(origin + "/v1/edition"), env);
  assert.equal(response.status, 200);
  const edition = await response.json();
  assert.deepEqual(edition.companies, []);
  assert.equal(edition.logoDirectory.logos.length, Object.keys(roster.companies).length);
});
