#!/usr/bin/env bash
#
# release.sh — publish OpenVST Manager builds, catalog.json, and screenshots to the PUBLIC releases repo.
#
# Daily development lives in this private source repo (alan-m-OpenVSTManager).
# CI builds and signs the Windows installer + SHA256SUMS.txt + SHA256SUMS.txt.sig as the
# `manager-release-bundle` workflow artifact. This script downloads that artifact from a successful
# workflow run for the target tag, syncs catalog.json + docs/screenshots to the public releases repo
# (alan-m-OpenVSTManager-releases), and creates/updates the GitHub Release there.
#
# Usage: ./release.sh [vX.Y.Z]

set -euo pipefail

SOURCE_REPO="alanmarcero/alan-m-OpenVSTManager"
RELEASE_REPO="alanmarcero/alan-m-OpenVSTManager-releases"
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
RELEASE_REPO_DIR="$PROJECT_DIR/.release-repo"

cd "$PROJECT_DIR"

VERSION="$(node -p "JSON.parse(require('fs').readFileSync('package.json','utf8')).version")"
TAG="${1:-v$VERSION}"
if [[ ! "$TAG" =~ ^v ]]; then
  TAG="v$TAG"
fi

echo "==> Publishing OpenVST Manager $TAG to $RELEASE_REPO"

# --- Locate a successful CI run for this tag (falling back to HEAD SHA) ---
TAG_SHA="$(git rev-parse --verify "refs/tags/${TAG}^{commit}" 2>/dev/null || true)"
RUN_ID="$(gh run list -R "$SOURCE_REPO" --workflow build.yml --branch "$TAG" --status success --limit 1 --json databaseId --jq '.[0].databaseId // empty' 2>/dev/null || true)"
if [ -z "$RUN_ID" ] && [ -n "$TAG_SHA" ]; then
  RUN_ID="$(gh run list -R "$SOURCE_REPO" --workflow build.yml --commit "$TAG_SHA" --status success --limit 1 --json databaseId --jq '.[0].databaseId // empty' 2>/dev/null || true)"
fi
if [ -z "$RUN_ID" ]; then
  echo "ERROR: No successful build.yml run found on $SOURCE_REPO for tag $TAG${TAG_SHA:+ ($TAG_SHA)}." >&2
  echo "Push tag $TAG to $SOURCE_REPO and wait for build.yml to succeed before running release.sh." >&2
  exit 1
fi

STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR"' EXIT

echo "==> Downloading manager-release-bundle from run ${RUN_ID}..."
gh run download "$RUN_ID" -R "$SOURCE_REPO" -n manager-release-bundle -D "$STAGE_DIR"

if [ ! -f "$STAGE_DIR/SHA256SUMS.txt" ] || [ ! -f "$STAGE_DIR/SHA256SUMS.txt.sig" ]; then
  echo "ERROR: manager-release-bundle is missing SHA256SUMS.txt or SHA256SUMS.txt.sig" >&2
  exit 1
fi

# --- Ensure the releases-repo clone exists and is current ---
if [ ! -d "$RELEASE_REPO_DIR/.git" ]; then
  gh repo clone "$RELEASE_REPO" "$RELEASE_REPO_DIR"
else
  git -C "$RELEASE_REPO_DIR" pull --ff-only origin main
fi
git -C "$RELEASE_REPO_DIR" config user.name "Alan Marcero"
git -C "$RELEASE_REPO_DIR" config user.email "221119764+alanmarcero@users.noreply.github.com"

# --- Sync public catalog.json and screenshots ---
cp "$PROJECT_DIR/catalog.json" "$RELEASE_REPO_DIR/catalog.json"
mkdir -p "$RELEASE_REPO_DIR/docs/screenshots"
for shot in library.png dark.png cyberpunk.png installed.png; do
  if [ -f "$PROJECT_DIR/docs/screenshots/$shot" ]; then
    cp "$PROJECT_DIR/docs/screenshots/$shot" "$RELEASE_REPO_DIR/docs/screenshots/$shot"
  fi
done

if [ -n "$(git -C "$RELEASE_REPO_DIR" status --porcelain)" ]; then
  git -C "$RELEASE_REPO_DIR" add catalog.json docs/screenshots
  git -C "$RELEASE_REPO_DIR" commit -q -m "Release $TAG"
  git -C "$RELEASE_REPO_DIR" push -q origin main
  echo "==> Pushed updated catalog.json and screenshots to $RELEASE_REPO"
fi

# --- Publish GitHub Release on the public releases repo ---
NOTES_FILE="$STAGE_DIR/release-notes.md"
cat > "$NOTES_FILE" <<'EOF'
Install, update and manage Alan Marcero's audio plugins directly from GitHub Releases.

Windows: download the x64 setup EXE. This build is unsigned, so Windows may show a publisher warning.
macOS and Linux prebuilt packages are disabled for now.
EOF

ASSETS=()
for f in "$STAGE_DIR"/*; do
  [ "$(basename "$f")" = "release-notes.md" ] && continue
  ASSETS+=("$f")
done

if gh release view "$TAG" --repo "$RELEASE_REPO" >/dev/null 2>&1; then
  echo "==> Release $TAG exists — uploading/overwriting assets"
  gh release upload "$TAG" "${ASSETS[@]}" --repo "$RELEASE_REPO" --clobber
else
  echo "==> Creating release $TAG on $RELEASE_REPO"
  gh release create "$TAG" "${ASSETS[@]}" --repo "$RELEASE_REPO" \
    --target main \
    --title "$TAG" \
    --notes-file "$NOTES_FILE"
fi

echo ""
echo "✓ Published $TAG to https://github.com/${RELEASE_REPO}/releases/tag/${TAG}"
