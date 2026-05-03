#!/bin/sh
set -e
# Named volume backend_node_modules overlays the image; bind-mounted package-lock.json
# can be newer than what was installed in the volume. Re-run npm ci when lockfile changes.
STAMP="node_modules/.tomo_package_lock_copy"
if [ ! -f node_modules/@nestjs/swagger/package.json ] || ! cmp -s package-lock.json "$STAMP" 2>/dev/null; then
  echo "docker-entrypoint: npm ci (fresh or outdated node_modules vs package-lock.json)..."
  npm ci
  mkdir -p node_modules
  cp package-lock.json "$STAMP"
fi
exec "$@"
