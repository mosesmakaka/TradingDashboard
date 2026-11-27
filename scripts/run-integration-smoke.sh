#!/usr/bin/env bash
# Agent 5 integration smoke (additive; sample data only).
# Chain: upload -> encrypt -> store -> search -> summarize -> display,
# without private data leakage. No network, no keys, no paid infrastructure.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

node --test test/integration-smoke.test.js
