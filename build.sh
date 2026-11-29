#!/usr/bin/env bash
# nodebb-plugin-captchala packer.
#
# NodeBB plugins are distributed via npm. This script vendors the shared
# saas-app-core server helpers (validate / issueServerToken) into
# vendor/saas-app-core/ and produces:
#   - release/nodebb-plugin-captchala-<version>.tgz   (npm pack, canonical)
#   - release/nodebb-plugin-captchala-<version>.zip   (offline distribution)

set -euo pipefail

PLUGIN_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGINS_ROOT="$(cd "$PLUGIN_DIR/.." && pwd)"
CORE_DIR="$PLUGINS_ROOT/shared/saas-app-core"
VERSION="${VERSION:-$(cat "$PLUGINS_ROOT/VERSION" 2>/dev/null || node -p "require('$PLUGIN_DIR/package.json').version")}"
RELEASE_DIR="$PLUGIN_DIR/release"

echo "==> nodebb-plugin-captchala $VERSION"
mkdir -p "$RELEASE_DIR"

# 1. Vendor saas-app-core (build it first when dist/ is missing).
#    Outside the monorepo (standalone repository) the committed vendor copy is used.
if [ -d "$CORE_DIR" ]; then
	if [ ! -f "$CORE_DIR/dist/validate.js" ]; then
		( cd "$CORE_DIR" && nice -n19 npx tsc -p tsconfig.json )
	fi
	rm -rf "$PLUGIN_DIR/vendor"
	mkdir -p "$PLUGIN_DIR/vendor/saas-app-core"
	cp "$CORE_DIR/dist/validate.js" "$PLUGIN_DIR/vendor/saas-app-core/validate.mjs"
fi

# 2. Syntax check.
( cd "$PLUGIN_DIR" && npm test --silent )

# 3. npm pack (what npm publish would upload).
rm -f "$RELEASE_DIR"/nodebb-plugin-captchala-"$VERSION".tgz
( cd "$PLUGIN_DIR" && npm pack --pack-destination "$RELEASE_DIR" >/dev/null )

# 4. Offline ZIP of the same contents.
ZIP_PATH="$RELEASE_DIR/nodebb-plugin-captchala-$VERSION.zip"
rm -f "$ZIP_PATH"
( cd "$PLUGIN_DIR" && zip -qr "$ZIP_PATH" \
	package.json plugin.json library.js README.md LICENSE \
	lib/ static/ languages/ vendor/ )

echo "==> wrote:"
ls -lh "$RELEASE_DIR"/*"$VERSION"*
