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

| Tracked artifact | Raw bytes | Local gzip bytes |
|---|---:|---:|
| `public/js/overview.js` | 230,658 | 71,305 |
| `dist/standalone.html` | 579,593 | 186,505 |

Sizes were measured from Git blobs. Gzip used Python’s `gzip.compress` at level 9 with `mtime=0`. These figures describe local artifact size. Deployed transfer size and cache behavior remain unverified.

Run `node docs/engineering/investigations/TD-P02/evidence/measure-calculations.cjs` from the checkout to repeat the timings. [Measurement script](evidence/measure-calculations.cjs)
