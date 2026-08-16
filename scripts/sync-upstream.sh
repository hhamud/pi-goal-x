#!/usr/bin/env bash
# Pull tmonk/pi-goal-x into this fork's main and push.
# Usage: scripts/sync-upstream.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

if [[ -n "$(git status --porcelain)" ]]; then
	echo "Working tree is dirty. Commit or stash first." >&2
	exit 1
fi

git fetch origin
git fetch upstream
git checkout main
git merge --ff-only origin/main
if git merge-base --is-ancestor upstream/main HEAD; then
	echo "Already up to date with upstream/main ($(git rev-parse --short HEAD))."
	exit 0
fi

echo "Fast-forwarding main to upstream/main..."
git merge --ff-only upstream/main
git push origin main
echo "Synced to $(git rev-parse --short HEAD)."
echo "Reload pi (or /reload) so the installed package is picked up after the next pi update --extensions."
