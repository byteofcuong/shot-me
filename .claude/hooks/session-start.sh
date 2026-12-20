#!/usr/bin/env bash
# SessionStart: show the latest handoff note so a new session picks up where the last one stopped.
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
dir="$root/docs/handoff"
latest=$(ls -1 "$dir"/[0-9]*.md 2>/dev/null | sort | tail -n 1)
echo "== Shot Me: project context =="
echo "Branch: $(git -C "$root" branch --show-current 2>/dev/null)"
if [ -n "$latest" ]; then
  echo "Latest handoff: ${latest#$root/}"
  echo "----"
  head -n 80 "$latest"
else
  echo "No handoff note yet."
fi
echo "----"
echo "Domain terms: docs/ontology.md. Decisions: docs/decisions/."
exit 0
