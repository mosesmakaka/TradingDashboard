import assert from "node:assert/strict";
import test from "node:test";
import { curateLinks, studyMarket, readIntelligence } from "../scripts/issuer-intelligence.mjs";

test("issuer curation keeps dated labels, rejects unrelated domains and deduplicates document URLs", () => {
  const page = "https://www.example.com/investors";
  const result = curateLinks([
    { href: "/annual.pdf#summary", label: "  Integrated  Annual Report 2025 " },
    { href: "/annual.pdf", label: "Integrated Annual Report 2025" },
    { href: "/earlier.pdf", label: "Financial Results 2024" },
    { href: "https://other.example/annual.pdf", label: "Annual Report 2026" },
    { href: "http://www.example.com/latest", label: "Annual Report 2026" },
    { href: "/jobs", label: "Work at our company" }
  ], page);
  assert.deepEqual(result.map(entry => [entry.url, entry.category, entry.referenceYear]), [
    ["https://www.example.com/annual.pdf", "Annual report", 2025],
    ["https://www.example.com/earlier.pdf", "Results or investor material", 2024]
  ]);
});

test("market breadth uses the paired population and omits unpaired and source-switched symbols", async () => {
  const prior = "2026-11-23";
  const latest = "2026-11-24";
  const quote = (price, asOf) => ({ price, asOf });
  const study = studyMarket([
    { date: prior, source: "Provider", quotes: { UP: quote(100, prior), FLAT: quote(40, prior), DOWN: quote(20, prior), SWITCH: quote(20, prior) } },
    { date: latest, source: "Provider", quotes: { UP: quote(110, latest), FLAT: quote(40, latest), DOWN: quote(10, latest), NEW: quote(20, latest) } },
    { date: latest, source: "Different provider", quotes: { SWITCH: quote(40, latest) } }
  ]);
  assert.equal(study.quoteDate, latest);
  assert.deepEqual([study.comparableSymbols, study.rising, study.falling, study.unchanged, study.unusual], [3, 1, 1, 1, 0]);
  assert.equal(await readIntelligence({ prepare: () => ({ bind: () => ({ first: async () => null }) }) }), null);
});
