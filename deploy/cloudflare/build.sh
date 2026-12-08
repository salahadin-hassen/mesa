#!/usr/bin/env bash
# Assembles the edge assets: the built React app plus the seed dish photos.
# Deploy with: deploy/cloudflare/build.sh && npx wrangler deploy --config deploy/cloudflare/wrangler.jsonc
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
(cd "$ROOT/frontend" && npm run build)
rm -rf "$HERE/dist"
cp -r "$ROOT/frontend/dist" "$HERE/dist"
mkdir -p "$HERE/dist/media/menu"
cp "$ROOT"/backend/media/menu/seed-*.webp "$HERE/dist/media/menu/"
echo "Edge assets ready in $HERE/dist"
