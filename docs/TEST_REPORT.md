# Verification report

## 2026-11-25 physical deployment checkpoint

| Check | Actual result |
| --- | --- |
| Full repository Node suite | Node v24.22.3, node --test, 114 passed, zero failed or skipped. Includes historical ledger, market data, order monitor, research, mobile authentication, server and Document Desk tests. |
| Test setup | Initial checkout lacked @simplewebauthn/server. Installed locked dependencies with npm ci --ignore-scripts. A sandboxed rerun denied loopback binds. The final passing run permitted localhost test servers. |
| Native build | Xcode 26.5, shared ZiidiAssist scheme, Debug, generic iOS device destination. BUILD SUCCEEDED for app and embedded QuoteWidget. One warning about skipping stripping of the signed extension. The Document Desk slice builds and copies the sample resource. |
| Packaging | Both generated signing entitlement inputs listed group.com.ziidiassist.portfolio. CoreDevice could not enumerate the on-device group directory, reporting StreamingAction error 3. This check does not establish widget runtime behavior. |
| Physical startup | iPhone 15 Pro install and launch succeeded. Later process query found the executable. See DEVICE_DEPLOYMENT.md. |
| Native test coverage | The shared scheme has no configured XCTest target. No native UI, VoiceOver, Instruments or screenshot acceptance result was obtained in this run. |

The passing Node suite covers repository logic and local service fixtures. Live passkey authentication, performance on large accounts, privacy masking across routes, widget rendering and public distribution signing still need independent verification.

## On-device assistant evidence checks

The standalone Swift checks in ios/Tests/PortfolioEvidenceChecks.swift passed against the production evidence actor on macOS. Fixtures exercise ticker filtering, pagination through the last trade, missing historical prices, pinned symbols without quotes, exclusion of private receipt text and row IDs, voided journal entries, incomplete performance reports and malformed date-range input. The final Node suite passed all 104 tests, including the new adapter test for 52-week reference data, historical dividends, empty daily coverage and order-book price/quantity pairs. The signed Debug iOS build succeeded. These checks exercise retrieval and data boundaries. They do not measure the quality of a generated answer.

## Renaissance checkpoint

The repository Node regression suite passed all 104 tests. These tests exercise shared financial, server and adapter behavior. The project still has no configured XCTest target for gesture or screen regression coverage.

Xcode 26.5 signed the Renaissance Debug app and widget for iOS successfully. This build used the checkout with the pre-existing native work in progress. Local Chrome rendered the three concept studies. A screenshot request timed out. The first simulator attempt stalled at device-specific asset processing and was stopped to let the physical build finish.

## Alpha checkpoint

The full Node suite passed 108 tests. The added fixtures verify same-session freshness, held-out anomaly scoring, unavailable estimates for constant baselines, quoted sector filters, input rejection before tenant reads, decimal half-cent rounding and parity between the server report and the native JavaScript adapter. The bundled sample yields two comparable symbols and is identified as synthetic.

## Document Desk slice

`public/data/document-desk.json` contains a synthetic sample with source, as-of, period, unit and denominator provenance; `test/document-desk.test.mjs` was added to exercise fixtures, filtering, comparison, briefing paths, persistence and explicit malformed-period/denominator refusals. The Worker and Node server accept the same `/api/v1/documents`, `/api/v1/documents/{id}`, `/api/v1/documents/{id}/facts`, `/api/v1/briefings` and `/api/v1/comparisons` contracts.

Node v24.22.3, `node --test`: 114 tests, 114 passed, 0 failed, 0 skipped. The final run used the repository’s standard suite from `/Users/moses/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --test` because the default shell PATH did not expose Node. Xcode 26.5 signed and built the Document Desk slice in Debug after adding search, status/type/source filters and dated fact views; physical device workflows were not re-verified in this checkpoint. Xcode reported one preexisting warning about skipping stripping of the signed QuoteWidget extension.

Wrangler 4.149.0 bundled the Worker successfully using a deployment dry run. Xcode 26.5 successfully built and signed the Alpha app and widget after splitting the SwiftUI view and correcting a state binding. The physical build includes the pre-existing native worktree changes. Production Worker deployment and authenticated end-to-end research calls remain outside this verification.

## Issuer intelligence and feedback checkpoint

The full Node regression suite passed all 116 tests, including link curation, cross-source quote exclusion, market breadth and existing mobile handoff checks. Wrangler 4.149.0 packaged the Worker successfully in a deployment dry run. A direct iPhone SDK source check passed with the existing Foundation Models macro call sites omitted in temporary copies. The normal full compile did not finish. The direct full Swift invocation could not load the existing Foundation Models macro plugin. Signed installation and device interaction remain unverified.

A fixture run in the local Workerd runtime exercised the packaged Worker end to end. The API returned 503 before indexing, the daily handler parsed HTML and persisted a D1 edition, and the API returned six indexed issuers and a regulator source afterward. This used fixture HTML. Live upstream extraction and the first hosted cron run remain acceptance checks.

## Signed iPhone launch verification

The clean source build exposed missing privacy and quote model definitions, a dated chart selection compile error, and a Foundation Models macro plugin failure. Commits ad87ccf and 7b1f336 resolve those build issues. Xcode 26.5 compiled the app and widget, and the separately compiled asset catalog was assembled before development signing. Strict signature verification, physical installation, launch and a separate process query passed. This check establishes startup on the iPhone 15 Pro.

## Metal and Central Intelligence verification

Xcode 26.5 completed the iPhone Debug compile using the previously documented separate asset and signing path. The Mac Metal runtime compiled the embedded shader and created a pipeline with the specified color and depth attachments. Four issuer intelligence regression checks passed. Wrangler packaged the Worker in a dry run. A local Workerd and D1 fixture verified initial indexing, additions, retitled links and retained activity after a source failure. The shader check establishes pipeline creation. It does not exercise the finished iPhone view, its gestures or accessibility settings.

## Standalone API verification

Eight targeted Node tests passed. They cover issuer changes, source boundaries, publisher dates and imagery, ticker and deal classification, research pagination, assistant citation validation, company dossiers and unavailable quotes. Wrangler packaged the standalone Worker. The native iPhone Debug build succeeded.

On 2026-11-25 the standalone Cloudflare Worker stored its first live edition and its six-hour cron was registered. Public health, status, edition, news, market, brief, deals, company and search routes returned 200 JSON. The index reported five of seven issuer and regulator sources, two publisher feeds and 36 headlines. KCB returned 12 disclosures and 12 matching search records. The edition had no matching deal signals. The market screen returned the documented 503 because the provider is unconfigured. The live brief was evidence-only. Free allowance, live quote credentials and physical iPhone acceptance were not verified.

## NSE logo directory and company events

The iOS logo consumer compiled in Debug for generic iOS with signing and asset compilation disabled. On 2026-11-26 all 128 Node tests passed, including roster and PNG integrity, logo GET, HEAD and conditional requests, prior-edition compatibility, ticker recognition, event grouping, conflicting numbers and filter validation. Wrangler packaged the updated Worker in dry-run mode. The dedicated production database returned a count of 65 artwork rows. Automatic review blocked production Worker deployment, so the new public routes have no production verification.

The bundled Worker handler passed a local SQLite integration check. It returned all 65 PNGs byte-for-byte with matching ETags, handled the HF Group alias and conditional requests, injected the catalog into an older stored edition and recognized a Quick Mart results event from saved news. The local Miniflare workerd process reported an internal startup error, so this check ran the bundle under Node with the real SQLite schema and seed data.

After deployment authorization on 2026-11-26, Cloudflare deployed the Worker bundle for `f53b3f5`. All 65 production PNG responses returned HTTP 200 and matched the checked-in bytes and SHA-256 ETags. The HF Group alias, HEAD, conditional 304, unknown-symbol 404 and edition catalog passed. The stored edition at 06:15 UTC returned three event groups with attributed evidence. KCB and event-type filtering passed, as did invalid-filter 400s and health, status and company route checks. Cloudflare confirmed the D1 binding, refresh secret binding, disabled AI flag and six-hour cron remained configured.

## Native Central Intelligence connection

The app's Swift HTTP client ran against production on 2026-11-26. It decoded three event groups, verified the filtered event contract, received 12 KCB evidence matches, decoded publisher status and found 65 logos in the edition. The screener response mapped to the documented comparable-quotes unavailable state.

The final generic iOS Debug build passed with signing and asset catalog compilation disabled. The research SwiftUI panels also passed an iOS SDK type check.

The final Intel iOS Simulator Debug build passed with the app assets and widget included. Simulator launch could not be verified. The isolated iPhone 17 Pro simulator stalled during LaunchServices data migration on two boot attempts and app installation returned a simulator service error.

The physical iPhone Debug build succeeded with signing and app asset compilation enabled. Strict bundle signature verification passed. CoreDevice confirmed installation, launch and a running process on the iPhone 15 Pro. A fresh public cache written after launch decoded as a production Central Intelligence edition dated 06:15 UTC with 65 available logo entries. This verified the on-device edition fetch. The individual research controls were not exercised on the phone.

## Scheduled research desk

The repository tests cover source retention on a scheduled news run, the archive write, stable catalyst identity, repeat-alert suppression and account opt-in isolation. Wrangler dry-run packaging passed for both Workers. Production checks passed for the research desk, watchlist scope, inbox, archive and existing 65-logo catalog after an operator refresh. The 07:14 UTC edition contained 36 headlines, three follow-ups and three conditional scenarios. Five of seven issuer and regulator sources and both publisher feeds indexed. Cloudflare returned both updated cron expressions. The first production refresh was operator-triggered. The local scheduled handler was verified against SQLite and simulated feed failures.

The signed app and widget build passed and was installed and launched on the iPhone 15 Pro. The live app cached the new production edition. APNs delivery and model inference remain unverified in production because the account Worker lacks APNs bindings and available AI allowance could not be verified.

## Embedded feed and server-only assistant

All 137 repository tests passed. The Workers AI tests used simulated responses for the three model roles, source validation and interactive answering. A live Swift contract check decoded 12 general cards and five KCB cards. The production answer endpoint returned three HTTPS citations for a KCB question and kept a portfolio question outside the public research scope. Production inference remained off. The automated 07:30 UTC news run advanced the edition. The operator full run then indexed nine additional official links. The final signed iPhone build passed, installed, launched and was found running.

## Expanded sources, smarter Q&A and new research APIs

On 2026-11-26, `node --test test/central-*.test.mjs` passed 26 of 26 tests, and the full repository suite `node --test` (with localhost test servers permitted) passed 144 of 144 tests with zero failures or skipped tests. Added coverage in `test/central-questions.test.mjs` and `test/central-apis.test.mjs` exercises Atom feed parsing, `regulatory`/`macro`/`corporate action` classification, sector-group and synonym Q&A, analytical stock-thesis Q&A, expanded publisher and official source registries, `/v1/macro`, `/v1/compare`, `/v1/topics`, `/v1/analysis`, `/v1/analysis/{ticker}`, enriched `/v1/companies/{ticker}`, `/v1/status` (`marketSourceCoverage`), and `/v1/search?type=macro`. Production Worker deployment and live upstream reachability of the newly added feeds were not run in this check.

## Visual market research lab

On 27 November 2026 all 153 repository tests passed. Wrangler packaged the standalone Worker. The deployed /v1/lab returned seven Nairobi dates, 94 linked records and provider-unconfigured equity coverage on its 09:00 UTC edition.

## Mobile research delivery and layout

All 154 tests passed before the final two contract cases were added. All six Lab tests then passed, including both new cases. The deployed 09:30 UTC full edition returned 184,636 bytes and the phone edition returned 76,597 bytes. Both had the same timestamp.

## Physical release verification on 27 November 2026

The complete suite on commit 67f135a passed all 156 tests with zero skips. The signed physical-device build passed. The live 16:45 UTC Lab edition carried 94 source records. CBK readings were unavailable and the public equity quote provider was unconfigured.
