# Private-Document Mutation Origin Guard

**Date:** 2026-12-11  
**Scope:** Authenticated synthetic local requests; no deployed database or object store.

Node and Worker private-document adapters now require a matching request origin for both POST uploads and DELETE removals. The dispatcher checks origin before parsing upload JSON or opening document storage. A paired test sends an authenticated malformed-body POST and a DELETE with an attacker origin, expects matching 403 errors, and checks that metadata and encrypted objects remain unchanged and retrievable.

The focused `private-document-parity-dispatch.test.mjs` suite passes **2/2** with an external fail-if-called WebAuthn stub and local loopback permission. The added case confirms both adapters return 403 for hostile-origin POST and DELETE, do not parse malformed upload JSON, and preserve Worker metadata/object-write records plus both adapters' document listing and Node ciphertext retrieval. The test compares the exact Worker KV map before and after the hostile requests. `node --check` and `git diff --check` pass. The test did not call real WebAuthn. This is a missing explicit origin policy, not evidence that an attack occurred. `DocumentStorageFactory` has no checked call site in the iPhone app; the current disconnected Swift adapter sends no Origin and omits the required upload consent field, so it must be updated before native wiring. A future native caller needs a supported authentication/origin policy rather than assuming browser Origin semantics.

Independent review `/root/p02_next_gap_review` identified the absent origin check and noted the native-caller constraint. Agent 1 implemented the guard and parity assertions. No live document, account, simulator, or production storage was used. P02 remains partially complete; P03 remains on hold.
