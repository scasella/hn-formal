#!/usr/bin/env bash
# css-lint.sh <file.css>
#
# Static guard for the LLM-editable stylesheet (CONTRACT.md, candidate protocol
# step 2). Exit 0 if the file is acceptable; otherwise print one line with the
# reasons on stdout and exit 1. The rules live in css-lint.mjs, which the
# redesign loop imports directly, so CI and the loop cannot disagree.
set -eu
exec node "$(cd "$(dirname "$0")" && pwd)/css-lint.mjs" "$@"
