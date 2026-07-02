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

# The trailer must describe the committed snapshot. Unstaged changes would
# make the test run measure code that is not being committed.
if ! git diff --quiet; then
  echo "error: unstaged changes present; stage everything (git add) or stash before committing" >&2
  exit 1
fi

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
