#!/usr/bin/env bash
# ZIIDIASSIST-PROJECT-NOTICE-START
# ZIIDIASSIST  |  TRADINGDASHBOARD
# Repository : https://github.com/mosesmakaka/TradingDashboard
# Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
# File       : scripts/verify-interfaces.sh
# License    : Proprietary; see /LICENSE. This banner grants no license.
# Scope      : Original expression/design/code; third-party terms remain.
#              Architecture, methods, algorithms, and functional logic
#              are covered only where applicable law grants protection.
# ZIIDIASSIST-PROJECT-NOTICE-END
# Agent 5 verification scaffolding (additive; preserves existing work).
# Runs: full Node test suite, fixture + interface + zero-billing checks,
#       git diff --check (unstaged + staged), pbxproj lint, integration smoke.
# Runs every check, reports each, exits non-zero if ANY check fails.
# Does not skip, hide, or modify pre-existing or concurrent work.
# No network, no paid infrastructure, no provider SDKs, no secrets.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

FAILURES=0
note_failure() { echo "CHECK FAILED: $1" >&2; FAILURES=$((FAILURES + 1)); }

echo "== verify-interfaces: repository =="
echo "root: $ROOT"
node --version || note_failure "node --version"
git rev-parse --abbrev-ref HEAD || note_failure "git branch"

echo "== verify-interfaces: git diff --check (unstaged + staged) =="
git diff --check || note_failure "git diff --check (unstaged)"
git diff --cached --check || note_failure "git diff --cached --check (staged)"

echo "== verify-interfaces: JSON fixtures, interface consistency, zero-billing =="
node scripts/verify-fixtures.mjs || note_failure "verify-fixtures"

echo "== verify-interfaces: full Node test suite =="
if command -v npm >/dev/null 2>&1; then
  npm test || note_failure "npm test (full Node suite)"
else
  node --test || note_failure "node --test (full Node suite)"
fi

echo "== verify-interfaces: integration smoke =="
bash scripts/run-integration-smoke.sh || note_failure "integration smoke"

echo "== verify-interfaces: lint project.pbxproj =="
PBXPROJ="ios/ZiidiAssist.xcodeproj/project.pbxproj"
if [ ! -f "$PBXPROJ" ]; then
  note_failure "$PBXPROJ not found"
elif command -v plutil >/dev/null 2>&1; then
  plutil -lint "$PBXPROJ" || note_failure "plutil -lint $PBXPROJ"
else
  # Fallback when plutil is unavailable: structural sanity only.
  echo "plutil not found; running minimal structural check (NOT a full lint)"
  node --input-type=commonjs -e '
    const fs = require("fs");
    const s = fs.readFileSync(process.argv[1], "utf8");
    let depth = 0;
    for (const ch of s) { if (ch === "{") depth++; if (ch === "}") depth--; if (depth < 0) { console.error("unbalanced braces"); process.exit(1); } }
    if (depth !== 0) { console.error("unbalanced braces"); process.exit(1); }
    if (!s.includes("PBXProject")) { console.error("missing PBXProject"); process.exit(1); }
    console.log("minimal structural check OK");
  ' "$PBXPROJ" || note_failure "structural pbxproj check"
fi

echo "== verify-interfaces: re-check git diff --check =="
git diff --check || note_failure "git diff --check (final, unstaged)"
git diff --cached --check || note_failure "git diff --cached --check (final, staged)"

if [ "$FAILURES" -ne 0 ]; then
  echo "== verify-interfaces: $FAILURES check(s) FAILED ==" >&2
  exit 1
fi
echo "== verify-interfaces: OK =="
