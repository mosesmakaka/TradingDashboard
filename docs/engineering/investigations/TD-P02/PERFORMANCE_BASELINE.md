# Local Calculation and Artifact Baseline

Measured on 2026-12-02 at source revision `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`, using bundled Node 24.22.3 on macOS x64. The workloads use synthetic KES trades, complete dated quotes and an opening statement. Each row reports median and 95th percentile elapsed milliseconds for 60 sequential calls after 10 warmups. Module loading and fixture generation are outside the timed interval. The adapter row includes JSON input parsing, model work and output serialization in Node’s VM.

| Operation | 8 symbols, 120 trades, 30 snapshots | 40 symbols, 1,200 trades, 90 snapshots |
|---|---:|---:|
| Positions | 0.053 / 0.258 | 0.176 / 0.488 |
| Daily comparisons | 0.704 / 6.022 | 10.342 / 75.381 |
| Value history | 0.586 / 2.863 | 14.212 / 20.772 |
| iOS JavaScript adapter in Node VM | 3.743 / 9.707 | 27.989 / 37.068 |
| Performance ledger | 1.278 / 3.239 | 8.678 / 12.565 |

The larger input increased median value history and adapter time. The value history implementation filters and rebuilds positions for each date. Daily comparisons walk ordered trades once and price held symbols for each snapshot, but the observed upper tail was variable on this host. A single process run cannot distinguish scheduling, garbage collection and implementation costs. These timings describe the selected functions. Browser rendering, Swift and JavaScriptCore runtime, device startup, network latency, memory and production capacity remain unmeasured.

## Follow-up diagnostic

Repeated on 2026-12-09 with Node 24.22.3 on macOS x64, using the then-current shared worktree at `ccb2296` plus uncommitted contributor changes. The same script ran three sequential times; each run warmed each operation 10 times and collected 60 sequential samples. Each cell below is the median of the three run-level p50s / p95s, in milliseconds.

| Operation | 8 symbols, 120 trades, 30 snapshots | 40 symbols, 1,200 trades, 90 snapshots |
|---|---:|---:|
| Positions | 0.032 / 0.090 | 0.178 / 0.576 |
| Daily comparisons | 0.325 / 0.972 | 4.537 / 7.290 |
| Value history | 0.953 / 2.745 | 16.337 / 27.084 |
| iOS JavaScript adapter in Node VM | 2.413 / 5.017 | 28.363 / 35.887 |
| Performance ledger | 0.727 / 2.063 | 8.036 / 12.970 |

These are repeatable synthetic calculations on one development host, not a release benchmark. Run-to-run p95 values varied, particularly for large value history and adapter work. The previous row is from a different source revision, so differences are not evidence of a performance regression or improvement. No browser, Swift/JavaScriptCore, device, memory, battery, network, deployed-service or concurrent-user measurement was made.

| Tracked artifact | Raw bytes | Local gzip bytes |
|---|---:|---:|
| `public/js/overview.js` | 230,658 | 71,305 |
| `dist/standalone.html` | 579,593 | 186,505 |

Sizes were measured from Git blobs. Gzip used Python’s `gzip.compress` at level 9 with `mtime=0`. These figures describe local artifact size. Deployed transfer size and cache behavior remain unverified.

Run `node docs/engineering/investigations/TD-P02/evidence/measure-calculations.cjs` from the checkout to repeat the timings. [Measurement script](evidence/measure-calculations.cjs)
