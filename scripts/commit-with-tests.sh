#!/usr/bin/env bash
# Commit staged changes with a machine-generated Tests/Coverage trailer.
#
# Pipeline: typecheck -> full test suite with coverage -> build trailer from
# the vitest JSON artifacts -> git commit. Any failing test aborts the commit.
# The trailer numbers are never written by hand.
#
# Usage: scripts/commit-with-tests.sh "subject line" ["body paragraph"]
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

SUBJECT="${1:?usage: commit-with-tests.sh \"subject\" [\"body\"]}"
BODY="${2:-}"

echo "==> pnpm typecheck"
pnpm typecheck

echo "==> pnpm -r test:coverage"
pnpm -r test:coverage

echo "==> building commit trailer"
TRAILER="$(node scripts/build-test-trailer.mjs)"
echo "$TRAILER"

if [ -n "$BODY" ]; then
  git commit -m "$SUBJECT" -m "$BODY" -m "$TRAILER"
else
  git commit -m "$SUBJECT" -m "$TRAILER"
fi
