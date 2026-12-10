#!/usr/bin/env bash
# ZIIDIASSIST-PROJECT-NOTICE-START
# ZIIDIASSIST  |  TRADINGDASHBOARD
# Repository : https://github.com/mosesmakaka/TradingDashboard
# Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
# File       : scripts/run-integration-smoke.sh
# License    : Proprietary; see /LICENSE. This banner grants no license.
# Scope      : Original expression/design/code; third-party terms remain.
#              Architecture, methods, algorithms, and functional logic
#              are covered only where applicable law grants protection.
# ZIIDIASSIST-PROJECT-NOTICE-END
# Agent 5 integration smoke (additive; sample data only).
# Chain: upload -> encrypt -> store -> search -> summarize -> display,
# without private data leakage. No network, no keys, no paid infrastructure.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

node --test test/integration-smoke.test.js
