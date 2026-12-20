#!/usr/bin/env bash
# PreToolUse(Edit|Write): keep secrets and generated files out of hand edits.
f=$(jq -r '.tool_input.file_path // ""')
case "$f" in
  */.env|*/.env.*)
    case "$f" in */.env.example) exit 0 ;; esac
    echo "Blocked: do not write secrets files ($f). Use .env.example for keys' names only." >&2; exit 2 ;;
  */pnpm-lock.yaml|*/package-lock.json|*/yarn.lock)
    echo "Blocked: lockfiles are generated; run the package manager instead." >&2; exit 2 ;;
  */public/models/*.tflite|*/public/models/*.task|*/public/models/*.onnx)
    echo "Blocked: model binaries are downloaded by script, not edited." >&2; exit 2 ;;
esac
exit 0
