# Next mission

## TD-P02 — Complete Repository Investigation

**Status:** Active — investigation in progress (2026-12-02). P01 implementation is recorded, with incomplete baseline verification. The P02 checkpoint and artifacts are in `docs/engineering/investigations/TD-P02/`; do not treat the investigation as complete until its acceptance gaps are resolved.

Map the actual repository and compare source behavior with the current product and engineering records. Do not start a redesign or broad refactor as part of the investigation.

### Questions to resolve

- What are the actual app, worker, server and deployment boundaries, and which files own each behavior?
- Which financial calculations and domain contracts are shared, and where are their units, dates and provenance defined?
- What portfolio, market, risk, record, research and AI functionality is implemented, integrated, verified and deployed?
- How do authentication, authorization, account scoping, session expiry, uploads and local storage work?
- Which data providers and external services are used, under what configuration, licensing and cost constraints?
- What tests, builds and CI gates run today, and what are their current results?
- Which documented blockers, technical debt and security/privacy risks remain current?
- Where do product intent, documentation, source code and production behavior disagree?

### Expected output

Produce a source-backed repository map, capability registry, architecture findings, verified test/build baseline, prioritized risk and debt findings, and a proposed sequence for P03–P05. Label assumptions and unverified production claims explicitly. Preserve user changes and do not perform production operations.
