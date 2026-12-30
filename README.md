# OpenVST Manager

Desktop manager for Alan Marcero's 42 audio plugins on Windows, macOS, and Linux. Browse releases, install VST3, Audio Unit, and Standalone builds (`.exe`, `.app`, and Linux executables), choose formats globally or per plugin, read release notes, and keep managed plugins up to date from public GitHub Releases.

[Download the latest release](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest) | [All plugins at alanmarcero.com/plugins](https://alanmarcero.com/plugins)

## Beta status

OpenVST Manager and the plugins in its catalog are in beta. Prebuilt Windows x64, macOS Universal (`arm64` + `x86_64`), and Linux x64 releases are built in GitHub Actions across the catalog. Features and presets can change between versions.

![OpenVST Manager library in Light theme](docs/screenshots/library.png)

- Install VST3, Audio Units (macOS), and Standalone apps (`.exe` on Windows, `.app` on macOS, executable binaries on Linux) directly from public GitHub Releases.
- Select install formats globally, **per plugin group (`Drum`, `Synth`, `FX`)**, or per individual plugin directly on the main plugin list.
- Toggle Desktop shortcuts globally, **per plugin group (`Drum`, `Synth`, `FX`)**, or per individual plugin on Windows (`.lnk` with crisp multi-resolution 9-size `.ico` icons for Small through Extra-Large desktop icon sizes) and Linux (`.desktop` launchers) — for example, enable `Standalone (.exe)` and `Desktop shortcuts` on the **Synth** group alone in two clicks, or click **Sync shortcuts now** in Settings to repair missing icons.
- Browse collapsible `Drum`, `Synth`, and `FX` groups with update badges, `ROM required` badges on ROM-only hardware emulators, `Installed` and `Not Installed` sections, total on-disk footprint, unpacked install sizes, and `1–10` bell-curve usage-based CPU grades (`1` lowest, `10` highest) with measured `48 kHz` / `64-sample` ASIO CPU percentages.
- Install or update all plugins, a single group (`Install Synth`, `Update Synth`, etc.), a local `.zip`/`.tar.gz` archive (`Install from local archive…`), or one plugin at a time — with live progress, safe **Cancel** support mid-download, one-click **Launch** for installed Standalone builds on both rows and detail cards, and **Manage all plugins** to adopt unmanaged installs.
- Review **What’s New** release notes after updates with one-click **Copy as Markdown**, plus copy buttons on every release-notes card.
- Filter by plugin type or category, sort by CPU load, install size, name, or update date, and run multi-word smart search across plugin names, types, descriptions, firmware notices (`rom required` / `ready`), installed formats, and legacy aliases (such as `openMaster`, `openEDMKick`, `OpenAM01`, or `OpenNL3`).
- Choose standard or custom plugin folders, browse, **restore**, or delete stored backups in Settings, **export/import portable setup manifests** (`openvst-setup.json`) across Windows, macOS, and Linux, detect unmanaged plugins nested one subfolder deep, refresh file timestamps so DAWs rescan updates reliably, and automatically refresh disk state when returning to the app window.
- Switch between Light, Dark, and Cyberpunk themes (including native window titlebar and startup theme sync) from the main header.
- Browse cached releases and bundled plugin previews offline with no account, subscription, or background daemon.

<details>
<summary>Dark, Cyberpunk, and Installed views</summary>

![Dark theme browsing OpenAM synthesizers](docs/screenshots/dark.png)
![Cyberpunk theme browsing hardware ROM emulators](docs/screenshots/cyberpunk.png)
![Installed plugins view](docs/screenshots/installed.png)

[Generated cyberpunk studio artwork](public/artwork/cyberpunk-studio.png)
</details>

## Plugin catalog (42 plugins)

Download availability depends on each repository's published releases and your platform. Every `OpenAM-*` instrument comes pre-loaded with Alan Marcero's default patch banks; several hardware-level emulators also play out of the box via built-in standalone engines or bundled firmware, while others require user-supplied firmware dumps (see each repository's README for setup).

### Drums and effects (13)

| Plugin | Category | Type | CPU | Install size | Formats | Releases |
| --- | --- | --- | --- | --- | --- | --- |
| `openEDMDelay` | Delay | FX | 4/10 (3.9%) | 7.1 MB | VST3, AU, Standalone | [openEDMDelay](https://github.com/alanmarcero/openEDMDelay) |
| `openWallLimiter` | Mastering | FX | 6/10 (12.9%) | 10.7 MB | VST3, AU, Standalone | [openWallLimiter](https://github.com/alanmarcero/openWallLimiter) |
| `openGlitchFX` | Creative | FX | 3/10 (1.2%) | 10.2 MB | VST3, AU, Standalone | [openGlitchFX](https://github.com/alanmarcero/openGlitchFX) |
| `openEDMFilter` | Filter | FX | 6/10 (11.4%) | 11.2 MB | VST3, AU, Standalone | [openEDMFilter](https://github.com/alanmarcero/openEDMFilter) |
| `openKicker` | Instrument | Drum | 5/10 (5.5%) | 7.9 MB | VST3, AU, Standalone | [openKicker](https://github.com/alanmarcero/openKicker) |
| `openFruit` | Instrument | Drum | 3/10 (0.45%) | 11.4 MB | VST3, AU, Standalone | [openFruit](https://github.com/alanmarcero/openFruit) |
| `openClapper` | Instrument | Drum | 5/10 (4.5%) | 10.2 MB | VST3, AU, Standalone | [openClapper](https://github.com/alanmarcero/openClapper) |
| `openSmacker` | Instrument | Drum | 4/10 (3.0%) | 7.9 MB | VST3, AU, Standalone | [openSmacker](https://github.com/alanmarcero/openSmacker) |
| `openHatter` | Instrument | Drum | 5/10 (4.9%) | 10.2 MB | VST3, AU, Standalone | [openHatter](https://github.com/alanmarcero/openHatter) |
| `openSausage` | Creative | FX | 6/10 (8.7%) | 9.2 MB | VST3, AU, Standalone | [openSausage](https://github.com/alanmarcero/openSausage) |
| `openDucker` | Dynamics | FX | 4/10 (2.1%) | 10.9 MB | VST3, AU, Standalone | [openDucker](https://github.com/alanmarcero/openDucker) |
| `openTunerEQ` | Equalizer | FX | 5/10 (5.0%) | 10.4 MB | VST3, AU, Standalone | [openTunerEQ](https://github.com/alanmarcero/openTunerEQ) |
| `openBassSpace` | Mastering | FX | 3/10 (0.86%) | 8.6 MB | VST3, AU, Standalone | [openBassSpace](https://github.com/alanmarcero/openBassSpace) |

### Clean-room synthesizers (9)

These instruments come pre-loaded with Alan Marcero's patch banks and need no external ROMs.

| Plugin | Hardware reference | CPU | Install size | Formats | Releases |
| --- | --- | --- | --- | --- | --- |
| `OpenAM-01` | SH-01A (64-patch bank, Analog Unison) | 7/10 (15.2%) | 8.5 MB | VST3, AU, Standalone | [OpenAM-01](https://github.com/alanmarcero/OpenAM-01) |
| `OpenAM-08` | JP-08 (64-patch bank, Analog Unison) | 9/10 (22.7%) | 8.5 MB | VST3, AU, Standalone | [OpenAM-08](https://github.com/alanmarcero/OpenAM-08) |
| `OpenAM-SP` | Slim Phatty (100-patch bank, Analog Unison) | 5/10 (6.4%) | 8.6 MB | VST3, AU, Standalone | [OpenAM-SP](https://github.com/alanmarcero/OpenAM-SP) |
| `OpenAM-R2` | Prophet Rev2 / '08 (hardware-calibrated PA397 4-pole ladder, HF GBW Q, swept-cutoff substeps, waveshapers, Pin-6 hard sync, VCA thump & 8-voice tolerances, 128-patch bank, Analog Unison) | 8/10 (21.1%) | 7.7 MB | VST3, AU, Standalone | [OpenAM-R2](https://github.com/alanmarcero/OpenAM-R2) |
| `OpenAM-NL3` | Lead 3 (hardware-calibrated across 256-patch banks, Dual & Analog Unison) | 7/10 (18.9%) | 8.1 MB | VST3, AU, Standalone | [OpenAM-NL3](https://github.com/alanmarcero/OpenAM-NL3) |
| `OpenAM-DM12` | DeepMind 12 (`Alan M Bank A`, `AA1 Classic Analog`, 640 preset slots, Analog Unison, LCD scope) | 7/10 (15.5%) | 11.4 MB | VST3, AU, Standalone | [OpenAM-DM12](https://github.com/alanmarcero/OpenAM-DM12) |
| `OpenAM-ATC1` | ATC-1 (4 filter cartridges, Analog Unison, `Alan M Bank A` + 512 factory patches) | 6/10 (10.5%) | 8.7 MB | VST3, AU, Standalone | [OpenAM-ATC1](https://github.com/alanmarcero/OpenAM-ATC1) |
| `openValkyrie` | 3-oscillator stereo trancegate synth (42 waves, `Fatness`/`VCS`, 27-mode ZDF filter, `'VGRD'` `.fxb`/`.fxp`, 128-patch `Alan M Bank A`, Analog Unison) | 10/10 (24.6%) | 9.3 MB | VST3, AU, Standalone | [openValkyrie](https://github.com/alanmarcero/openValkyrie) |
| `openZeta` | 6-oscillator FFT-bandlimited waveshaping synth (14 shapers, 48-saw `MULTI`, Dual 36 dB `Separation` ZDF filters, `.fxb`/`.fxp`, 128-patch `Alan M Bank A`, Analog Unison) | 6/10 (11.0%) | 9.8 MB | VST3, AU, Standalone | [openZeta](https://github.com/alanmarcero/openZeta) |

### Hardware-level ROM emulators (18)

Public open-source emulators executing hardware firmware on emulated CPUs and DSPs, pre-loaded with Alan Marcero's default patch banks. Supply your own legally dumped firmware ROMs per each repository's README where required; `OpenAM-AlphaJuno2`, `OpenAM-CZ1`, `OpenAM-JX8P`, `OpenAM-K3`, `OpenAM-PSS680`, `OpenAM-SQ80`, and `OpenAM-TX81Z` also play out of the box via built-in standalone engines, and `OpenAM-VirusClassic` (OS 4.90 Build 061) and `OpenAM-VirusA` (OS 2.80 `v280g`) bundle their firmware directly.

| Plugin | Hardware emulated | CPU | Install size | Formats | Repository |
| --- | --- | --- | --- | --- | --- |
| `OpenAM-NL3-HW` | Lead 3 (hardware-calibrated MC68331 + 6x DSP56362, Analog Unison) | 9/10 (24.5%) | 12.2 MB | VST3, AU, Standalone | [OpenAM-NL3-HW](https://github.com/alanmarcero/OpenAM-NL3-HW) |
| `OpenAM-NL1` | Lead 1 (MC68331 + 3x DSP56002, Analog Unison) | 9/10 (23.4%) | 8.0 MB | VST3, AU, Standalone | [OpenAM-NL1](https://github.com/alanmarcero/OpenAM-NL1) |
| `OpenAM-ProphetVS` | Prophet VS (MC68000 + I-625 + CEM3379 + 3U Synth Programmer, Analog Unison) | 8/10 (20.5%) | 11.9 MB | VST3, AU, Standalone | [OpenAM-ProphetVS](https://github.com/alanmarcero/OpenAM-ProphetVS) |
| `OpenAM-PSS480` | PSS-480 / PSS-580 (65C02 + YM3420 + YM3419) | 4/10 (2.9%) | 10.6 MB | VST3, AU, Standalone | [OpenAM-PSS480](https://github.com/alanmarcero/OpenAM-PSS480) |
| `OpenAM-PSS680` | PSS-680 (65C02 + YM3420BF + YM3419B; standalone FM engine included) | 4/10 (3.1%) | 11.2 MB | VST3, AU, Standalone | [OpenAM-PSS680](https://github.com/alanmarcero/OpenAM-PSS680) |
| `OpenAM-Pulse` | Pulse / Pulse+ (dual MC68HC11E1 + ladder filter, Analog Unison) | 7/10 (19.2%) | 10.1 MB | VST3, AU, Standalone | [OpenAM-Pulse](https://github.com/alanmarcero/OpenAM-Pulse) |
| `OpenAM-SX240` | SX-240 (dual Intel 8031 + SYN-54 + BBD ensemble, Analog Unison) | 5/10 (7.9%) | 10.3 MB | VST3, AU, Standalone | [OpenAM-SX240](https://github.com/alanmarcero/OpenAM-SX240) |
| `OpenAM-SQ80` | SQ-80 (MC68B09E + ES5503 DOC + 24x CEM3379 across 3 boards, Analog Unison; 24-voice standalone Cross-Wave engine included) | 4/10 (2.1%) | 11.5 MB | VST3, AU, Standalone | [OpenAM-SQ80](https://github.com/alanmarcero/OpenAM-SQ80) |
| `OpenAM-K3` | K3 / K3m (8031 + 32 digital waves & 128-harmonic additive + 24x SSM2044 across 4 boards + MN3009 BBD chorus, Analog Unison; 24-voice standalone engine included) | 7/10 (16.9%) | 11.7 MB | VST3, AU, Standalone | [OpenAM-K3](https://github.com/alanmarcero/OpenAM-K3) |
| `OpenAM-CZ1` | CZ-1 (3 stacked dual-uPD7810 + uPD933 24-voice / 48-oscillator Phase Distortion boards + RC-10/RC-30, Analog Unison; 24-voice standalone PD engine included) | 7/10 (16.1%) | 10.9 MB | VST3, AU, Standalone | [OpenAM-CZ1](https://github.com/alanmarcero/OpenAM-CZ1) |
| `OpenAM-TX802` | TX802 (HD63B03Y + YM3609/YM2604) | 6/10 (9.7%) | 10.3 MB | VST3, AU, Standalone | [OpenAM-TX802](https://github.com/alanmarcero/OpenAM-TX802) |
| `OpenAM-TX81Z` | TX81Z + DT-81Z (HD63B03XP + YM2414 OPZ; standalone zero-ROM engine included) | 5/10 (6.6%) | 11.1 MB | VST3, AU, Standalone | [OpenAM-TX81Z](https://github.com/alanmarcero/OpenAM-TX81Z) |
| `OpenAM-AN1x` | AN1x (H8/3002 + dual YSS236-F VOP3 + YSS233-F, Analog Unison) | 8/10 (19.7%) | 11.3 MB | VST3, AU, Standalone | [OpenAM-AN1x](https://github.com/alanmarcero/OpenAM-AN1x) |
| `OpenAM-JX8P` | JX-8P + integrated PG-800 programmer (HD6303R + Intel 8031 + IR3R05, Analog Unison; standalone engine included) | 6/10 (11.9%) | 11.2 MB | VST3, AU, Standalone | [OpenAM-JX8P](https://github.com/alanmarcero/OpenAM-JX8P) |
| `OpenAM-AlphaJuno2` | Alpha Juno-2 + PG-300 (Intel 8032 + MB87123 DCO + IR3R05, Analog Unison; standalone engine included) | 6/10 (13.6%) | 11.0 MB | VST3, AU, Standalone | [OpenAM-AlphaJuno2](https://github.com/alanmarcero/OpenAM-AlphaJuno2) |
| `OpenAM-QS61` | QS6.1 (Hitachi H8/510 + SG/FX/Keyscan ASICs) | 6/10 (11.6%) | 10.6 MB | VST3, AU, Standalone | [OpenAM-QS61](https://github.com/alanmarcero/OpenAM-QS61) |
| `OpenAM-VirusClassic` | Virus Classic Keyboard (SAB 80C535-N + DSP56362, Analog Unison; ROM bundled (OS 4.90 Build 061)) | 7/10 (19.7%) | 13.0 MB | VST3, AU, Standalone | [OpenAM-VirusClassic](https://github.com/alanmarcero/OpenAM-VirusClassic) |
| `OpenAM-VirusA` | Virus A Keyboard (SAB 80C535-N + DSP56303, Analog Unison; ROM bundled (OS 2.80 v280g)) | 8/10 (22.6%) | 12.8 MB | VST3, AU, Standalone | [OpenAM-VirusA](https://github.com/alanmarcero/OpenAM-VirusA) |

### Classic desktop ports (2)

| Plugin | Category | Type | CPU | Install size | Formats | Releases |
| --- | --- | --- | --- | --- | --- | --- |
| `openClassicEQ` | Equalizer | FX | 2/10 (0.33%) | 5.8 MB | VST3, AU, Standalone | [openClassicEQ](https://github.com/alanmarcero/openClassicEQ) |
| `openClassicVis` | Analyzer | FX | 1/10 (0.04%) | 5.7 MB | VST3, AU, Standalone | [openClassicVis](https://github.com/alanmarcero/openClassicVis) |

## Install the manager

Every tagged release publishes prebuilt installers for Windows, macOS (Apple Silicon & Intel), and Linux alongside Ed25519-signed SHA-256 checksums (`SHA256SUMS.txt` + `SHA256SUMS.txt.sig`) on [GitHub Releases](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest):

| Platform | Architecture | Packages | Requirements |
| --- | --- | --- | --- |
| Windows | `x64` | Setup installer (`.exe`) | Windows 10 or later |
| macOS | Apple Silicon (`arm64`) | Disk image (`.dmg`) & portable archive (`.zip`) | macOS 13 or later |
| macOS | Intel (`x64`) | Disk image (`.dmg`) & portable archive (`.zip`) | macOS 13 or later |
| Linux | `x64` | `.AppImage`, Debian/Ubuntu package (`.deb`), & `.tar.gz` | 64-bit Linux desktop (GTK 3, NSS, ALSA) |

### Windows

Download `OpenVSTManager-*-win-x64.exe` from [the latest release](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest). The build has no commercial publisher certificate, so Windows SmartScreen may show a warning; verify the download came from `alanmarcero/alan-m-OpenVSTManager` before continuing. Desktop shortcuts for Standalone `.exe` plugins automatically generate multi-resolution `.ico` files (`16`–`256 px`, including `64`, `96`, and `128 px`) so icons stay sharp at Small, Medium, Large, and Extra-Large Windows desktop sizes.

### macOS

Download `OpenVSTManager-*-mac-arm64.dmg` (or `.zip`) for Apple Silicon, or `OpenVSTManager-*-mac-x64.dmg` (or `.zip`) for Intel, from [the latest release](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest). Both Apple Silicon and Intel archives are packaged and verified in GitHub Actions. Builds are ad-hoc signed, not Apple-notarized, so macOS may require **System Settings → Privacy & Security → Open Anyway** on first launch. If macOS reports the downloaded app as damaged, verify its SHA-256 hash against `SHA256SUMS.txt` before clearing the quarantine attribute:

```sh
xattr -dr com.apple.quarantine '/Applications/OpenVST Manager.app'
```

### Linux

Choose whichever format fits your distribution from [the latest release](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest):

- **AppImage (portable, auto-updatable):**
  ```sh
  chmod +x OpenVSTManager-*-linux-*.AppImage
  ./OpenVSTManager-*-linux-*.AppImage
  ```
- **Debian / Ubuntu (`.deb`):**
  ```sh
  sudo apt install ./OpenVSTManager-*-linux-*.deb
  ```
- **Tarball (`.tar.gz`):** extract anywhere and launch `OpenVST Manager`.

On Linux desktops, toggling Desktop shortcuts (globally, per group, or per plugin) writes executable `.desktop` launchers in `~/Desktop`.

## Plugin folders

| System | VST3 default | Audio Units | Standalone default |
| --- | --- | --- | --- |
| macOS | `~/Library/Audio/Plug-Ins/VST3` | `~/Library/Audio/Plug-Ins/Components` | `~/Applications` (or `/Applications`) |
| Windows | `%LOCALAPPDATA%/Programs/Common/VST3` (default) or `C:\Program Files\Common Files\VST3` | Not supported | `%LOCALAPPDATA%/Programs/OpenVST Standalone` (default) or `C:\Program Files\OpenVST Standalone` |
| Linux | `~/.vst3` (or `/usr/lib/vst3`) | Not supported | `~/.local/bin` (or `/usr/local/bin`) |

Settings lets you pick a standard plugin folder or set a custom directory. Add that folder to your DAW's VST3 search paths, close your DAW before replacing plugins, and rescan afterward. The manager never requests administrator privileges.

External unmanaged plugins are detected with their bundle version (or unknown version) and are not overwritten or deleted unless you confirm replacement or removal. When you change the target folder, previously managed plugins remain tracked and move on the next update or move action.

ZIP downloads are verified against GitHub's SHA-256 digest when provided. Archive extraction blocks path traversal, symlinks, conflicting names, and oversized files, and installation verifies every VST3 or Audio Unit bundle contains a non-empty compiled binary. Replacements are staged with rollback, installation receipts record exact paths and file identities, and a transaction journal recovers interrupted installs or removals on next launch.

## Build and run

Install Node.js 22.12+ (Node 24 recommended) and Git:

```sh
git clone https://github.com/alanmarcero/alan-m-OpenVSTManager.git
cd alan-m-OpenVSTManager
npm ci
npm start
```

`npm run dev` serves a browser preview; installing plugins requires the Electron desktop app.

```sh
npm run check              # core unit tests, TypeScript check, and Vite build
npm run check:screenshots  # verify every catalog screenshot on GitHub (or bundled fallback)
npm run sync:screenshots   # refresh public/bundled-screenshots/ from GitHub
npx playwright install chromium
npm run test:ui            # theme, layout, glyph, and interaction regressions
npm run test:desktop       # live Electron install/remove smoke test and screenshot refresh
npm run dist:mac           # macOS arm64 + x64 DMGs and ZIPs
npm run dist:mac:arm64     # macOS Apple Silicon DMG and ZIP
npm run dist:mac:x64       # macOS Intel DMG and ZIP
npm run dist:win           # Windows x64 setup EXE
npm run dist:linux         # Linux AppImage, .deb, and .tar.gz
```

On Debian/Ubuntu desktop systems, install the Electron GTK, NSS, X11, and ALSA libraries before packaging:

```sh
sudo apt-get install libgtk-3-0t64 libnss3 libasound2t64 libgbm1 libxss1 libxtst6 libfuse2t64
npm ci
npm run dist:linux
```

Run in a normal desktop session without disabling Electron's sandbox. If an AppImage cannot mount, pass `--appimage-extract-and-run` or use the `.tar.gz` archive.

## Command line

The source checkout exposes the manager core over CLI without opening a window:

```sh
npm run cli -- list --type synth
npm run cli -- install openKicker --format VST3,Standalone
npm run cli -- install openBassSpace --version v2.6.1 --format VST3
npm run cli -- install-file openKicker /absolute/path/to/openKicker-Windows.zip
npm run cli -- formats VST3,Standalone
npm run cli -- group-formats synth VST3,Standalone
npm run cli -- plugin-formats openWallLimiter VST3
npm run cli -- shortcuts synth on
npm run cli -- backups
npm run cli -- restore-backup openBassSpace-v2.6.0
npm run cli -- delete-backup openBassSpace-v2.6.0
npm run cli -- export-setup /absolute/path/to/openvst-setup.json
npm run cli -- import-setup /absolute/path/to/openvst-setup.json
npm run cli -- install-all --type synth
npm run cli -- manage-all
npm run cli -- update-all --type synth
npm run cli -- uninstall openBassSpace --format VST3
npm run cli -- paths
npm run cli -- paths Standalone /absolute/path/to/standalones
```

Pass `--data-dir /absolute/path` for isolated CLI settings and receipts. Unpackaged development builds also honor `OPENVST_DATA_DIR`. Do not run the CLI and desktop app concurrently against the same data directory.

Settings, receipts, cache, and the rotated activity log live in Electron's user-data folder: `~/Library/Application Support/OpenVST Manager` on macOS, `%APPDATA%/OpenVST Manager` on Windows, and `$XDG_CONFIG_HOME/OpenVST Manager` (`~/.config/OpenVST Manager`) on Linux.

## Releases and catalog

GitHub Actions runs unit tests, TypeScript/Vite builds, catalog screenshot verification, and Playwright UI regression tests on every push to `main` and pull request. Pushing a `v*` tag (or running a manual workflow dispatch, with optional `mac_runner` selection) also runs parallel cross-platform packaging jobs for Windows (`windows-latest`), macOS Apple Silicon (`mac-arm64` `.dmg` + `.zip`), macOS Intel (`mac-x64` `.dmg` + `.zip`), and Linux (`ubuntu-24.04`, building `.AppImage`, `.deb`, and `.tar.gz`), verifies each packaged binary and bundle architecture, and publishes all installers alongside `SHA256SUMS.txt` and `SHA256SUMS.txt.sig` to the GitHub Release in this repository. Native plugin release workflows are documented in [the plugin release audit](docs/plugin-release-audit.md).

`catalog.json` is bundled with the app and refreshed at runtime from `alan-m-OpenVSTManager`. Each catalog entry points to a public plugin repository under `github.com/alanmarcero/`, which hosts both the source and the GitHub Releases. Entries whose public repository is not live yet set `bundledFallback: true` so offline bundled screenshots remain verified without breaking CI. Asset names identify `macOS` (universal), `Windows` (x64), or `Linux` (x64); architecture tokens use `arm64`, `aarch64`, `x64`, or `x86_64`. The newest 100 releases are fetched per plugin.

## Credits

Built with a similar workflow to [The Usual Suspects Plugin Manager](https://theusualsuspects.io/downloads/plugin-manager) and its [Gearmulator source](https://github.com/dsp56300/gearmulator/tree/main/source/framework/tools/installer). This is an independent implementation with original UI and graphics. See [third-party credits](THIRD_PARTY.md) and [artwork prompts](assets/ARTWORK.md). OpenVST Manager is MIT licensed; individual plugins keep their own licenses and terms.
