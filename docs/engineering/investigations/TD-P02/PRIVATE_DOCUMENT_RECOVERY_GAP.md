# Interrupted Private-Document Upload Recovery Gap

**Date:** 2026-12-11  
**Scope:** Shared handler with a synthetic local metadata/storage fixture.

The upload handler first inserts a `documents` row with status `uploading`, then stores encrypted bytes, and finally changes the row to `uploaded`. Exceptions in the current process trigger compensation, but a process/runtime crash bypasses that code. A 48-hour-old synthetic `uploading` row with no object remains excluded from the list; detail retrieval returns 404; retrying the same document ID returns 409 and does not attempt another object write. `node --test test/document-storage.test.mjs` passes 8/8, including the characterization case.

No automatic age-based cleanup or resume was added. A timeout alone cannot distinguish a crashed upload from a legitimate slow operation. Since the D1 reservation and KV/R2 object write are not one atomic transaction, cleanup can also remove an object belonging to a winning retry. A safe recovery design needs a durable per-attempt identity/lease and conditional finalization, with object keys that prevent stale attempts from overwriting or deleting the winner, plus deployed-binding verification. This is a P02-established architectural reliability gap for P03; it is not evidence that production data is currently stranded. The evidence uses a fake database/storage adapter and does not test deployed D1, KV, or S3 semantics.

Independent review `/root/p02_next_gap_review` identified the stuck-reservation condition and warned against stale reclamation without a lease that cannot race active uploads. Agent 1 reproduced and documented the current behavior. No production document, object store, simulator, or account was used. P02 remains partially complete; P03 remains on hold.
