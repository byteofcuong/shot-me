#!/usr/bin/env bash
# PostToolUse(Edit|Write): format the touched file with the repo's Prettier, if installed. Never fails the edit.
f=$(jq -r '.tool_input.file_path // ""')
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
[ -z "$f" ] || [ ! -f "$f" ] && exit 0
case "$f" in
  *.ts|*.tsx|*.js|*.mjs|*.cjs|*.json|*.css|*.html|*.md) ;;
  *) exit 0 ;;
esac
prettier="$root/node_modules/.bin/prettier"
[ -x "$prettier" ] || exit 0
"$prettier" --write --log-level warn "$f" >/dev/null 2>&1 || true
exit 0
