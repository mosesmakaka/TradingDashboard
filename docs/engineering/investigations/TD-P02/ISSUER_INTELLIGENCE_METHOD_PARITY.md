# Issuer Intelligence Unsupported-Method Parity

**Date:** 2026-12-11  
**Scope:** Authenticated synthetic local requests; no deployed D1 or public snapshot.

The focused dispatch suite now sends malformed-body `POST /api/v1/issuer-intelligence` through authenticated Node HTTP and Worker `fetch` adapters. Both return `404 {"error":"Unknown endpoint."}` with matching JSON content type and no-store policy. The malformed body is not parsed. The Worker query trace contains only the active-session lookup; it does not read `app_meta` issuer data or initialize tenant records.

`node --check test/issuer-intelligence-dispatch.test.mjs` and `git diff --check` pass. The focused suite passes 4/4 using a temporary local `@simplewebauthn/server` stub that throws if called; the stub was removed afterward. This validates route dispatch and the tested error envelope, not authentication-provider behavior, deployed D1, or the successful issuer GET consumer.

Independent review: `/root/p02_next_gap_review` identified the missing authenticated unsupported-method branch and recommended the malformed-body parity case. Agent 1 implemented the test and checked that it does not read issuer or tenant data. P02 remains partially complete; P03 remains on hold.
