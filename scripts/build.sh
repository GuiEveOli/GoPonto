#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
cd "$project_root"
for file in client/*.js worker/index.js api/*.js; do node --check "$file"; done
node scripts/embed.mjs
if [[ -f .openai/hosting.json ]]; then
  cp .openai/hosting.json "$dist_root/.openai/hosting.json"
fi

echo "Built $dist_root"
