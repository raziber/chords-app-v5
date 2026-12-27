#!/usr/bin/env bash
# Build only the existing API Lambda's code package. No AWS calls.
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
output="${1:?Usage: package-dev-lambda.sh /absolute/path/to/empty-output-dir}"
[[ "$output" == /* && ! -e "$output/function.zip" ]] || { echo 'Use an absolute output directory without a function.zip file.' >&2; exit 1; }
mkdir -p "$output"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp "$root/aws/package.json" "$root/aws/package-lock.json" "$tmp/"
cp -r "$root/aws/src" "$tmp/"
(
  cd "$root/aws"
  npm ci --ignore-scripts
  npm test
  npm run check
)
(
  cd "$tmp"
  npm ci --omit=dev --ignore-scripts
  node --input-type=module -e "import('./src/handler.js').then(m => { if(typeof m.handler !== 'function') throw new Error('Missing Lambda handler export') })"
  # No arbitrary hidden/config files, test data, local credentials or SAM state.
  zip -q -r "$output/function.zip" src package.json package-lock.json node_modules
)
unzip -tq "$output/function.zip"
[[ "$(stat -c '%s' "$output/function.zip")" -lt 52428800 ]]
sha256sum "$output/function.zip" | cut -d' ' -f1
