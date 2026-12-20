#!/usr/bin/env bash
# PreToolUse(Bash): block destructive or out-of-policy commands.
cmd=$(jq -r '.tool_input.command // ""')
deny() { echo "Blocked by project hook: $1" >&2; exit 2; }
case "$cmd" in
  *"git push"*"--force"*|*"git push"*" -f"*) deny "force-push is not allowed in this repo." ;;
  *"git push"*" main"*|*"git push"*" master"*) deny "push to the main branch is not allowed; use the claude/* branch." ;;
  *"rm -rf /"|*"rm -rf / "*|*"rm -rf ~"*|*"rm -rf \$HOME"*) deny "dangerous rm." ;;
  *"git reset --hard"*) deny "git reset --hard discards work; ask the user first." ;;
esac
exit 0
