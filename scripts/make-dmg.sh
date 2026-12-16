#!/usr/bin/env bash
# Packages a built GroundUML.app into the styled macOS installer (.dmg): the
# drafting-table background with the drag-to-Applications arrow. Uses dmgbuild,
# which writes the Finder layout directly (no Finder automation needed).
#   npm run tauri build -- --target aarch64-apple-darwin --bundles app
#   scripts/make-dmg.sh aarch64-apple-darwin      # or x86_64-apple-darwin
# Output: src-tauri/target/<target>/release/bundle/dmg/GroundUML_<version>_<arch>.dmg
set -euo pipefail
cd "$(dirname "$0")/.."

target="${1:?usage: scripts/make-dmg.sh <aarch64-apple-darwin|x86_64-apple-darwin>}"
case "$target" in
  aarch64-apple-darwin) arch=aarch64 ;;
  x86_64-apple-darwin) arch=x64 ;;
  *) echo "unknown target: $target" >&2; exit 1 ;;
esac
version=$(node -p "require('./package.json').version")
bundle="src-tauri/target/$target/release/bundle"
app="$bundle/macos/GroundUML.app"
out="$bundle/dmg/GroundUML_${version}_${arch}.dmg"
[ -d "$app" ] || { echo "missing $app (build the app first)" >&2; exit 1; }

dmgbuild="${DMGBUILD:-}"
if [ -z "$dmgbuild" ]; then
  venv="src-tauri/target/dmgbuild-venv"
  [ -x "$venv/bin/dmgbuild" ] || { python3 -m venv "$venv" && "$venv/bin/pip" install -q dmgbuild; }
  dmgbuild="$venv/bin/dmgbuild"
fi

mkdir -p "$(dirname "$out")"
rm -f "$out"
"$dmgbuild" -s build/dmg-settings.py -D app="$app" -D background=build/dmg-background.tiff "GroundUML" "$out"
hdiutil verify "$out" >/dev/null
echo "$out"
