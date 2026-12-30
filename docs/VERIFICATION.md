# Verification

Initial `0.1.0` verification ran on 2026-10-21.

## Local checks

- Core suite (63 tests): covers archive path safety, symlinks, case collisions, size limits, CRC, download redirects, GitHub caching, rate limits, UTF-8, platform selection, receipts, replacement, removal, and subprocess crash recovery.
- Browser suite (9 tests): verifies Light, Dark, and Cyberpunk themes at 1220x820 and 860x620, control spacing, theme persistence, settings, removal dialogs, retry, and mixed-version updates.
- Live Electron macOS flow: downloads openMaster `v1.0.0`, installs legacy `Analog Master Strip.vst3`, updates to `v1.0.1` (`openMaster.vst3`), and removes the plugin in a temporary folder.
- Published archive check: installs, detects, and removes all 15 plugin ZIPs (18 VST3/AU installs) with checksum verification in temporary folders.
- Local macOS `arm64` DMG: launches, loads 7 plugins over the production protocol, and passes `codesign --verify --deep --strict`.

## GitHub build verification

[Run 39611453549](https://github.com/alanmarcero/alan-m-OpenVSTManager/actions/runs/39611453549) passed at commit `5691af80fdbd0ffd0161599ac24a4db2f165670c`:

- Ubuntu: 63 core tests, TypeScript/Vite build, and 9 browser tests.
- Windows x64: 63 core tests, NSIS EXE build, and packaged launch check.
- macOS: 63 core tests, `arm64` and `x64` DMG builds, and packaged `arm64` launch check.

Both DMGs passed integrity, signature, and architecture checks. [Version 0.1.0](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/tag/v0.1.0) ships those exact artifacts.

## Fixes found during verification

- Electron readiness initialization now runs after module evaluation.
- The catalog lists the legacy openMaster bundle name for migration.
- Release-note decoding preserves UTF-8 across chunk boundaries.
- Log and cache cleanup errors do not mark committed installs as failed.
- `updateAll` compares semantic versions per format and promotes prereleases to stable.
- Windows file IDs use `BigInt` decimal strings to avoid precision loss.
- Packaging and docs require macOS 13 to match the Electron runtime.

## Scope and limitations

OpenVST Manager installs plugin files; it does not host audio plugins. DSP and pluginval checks run in each plugin repo and appear in [the release audit](plugin-release-audit.md). Windows installers are unsigned and macOS builds are ad-hoc signed, not notarized.

Formats in one archive commit together. Separate per-format archives commit independently, and the UI refreshes state if a later archive fails.

Runtime npm dependencies report no known vulnerabilities. The build-only `electron-builder` tree had a moderate `sprintf-js` advisory with no patch at verification time; it is not shipped in the runtime bundle.
