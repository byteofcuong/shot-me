#!/usr/bin/env bash
# Stop: if code under apps/ or packages/ changed but docs/ontology.md did not, remind once (non-blocking).
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$root" 2>/dev/null || exit 0
changed=$(git status --porcelain 2>/dev/null | awk '{print $2}')
echo "$changed" | grep -qE '^(apps|packages)/.*\.(ts|tsx)$' || exit 0
if echo "$changed" | grep -qE '(types|schema|protocol|events)'; then
  if ! echo "$changed" | grep -q '^docs/ontology.md$'; then
    echo '{"systemMessage":"Shared types/events changed but docs/ontology.md did not. Consider running the ontology skill."}'
  fi
fi
exit 0
