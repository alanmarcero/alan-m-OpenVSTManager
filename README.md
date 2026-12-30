# OpenVST Manager

OpenVST Manager is a desktop installer for Alan Marcero's 42 audio plugins on Windows, macOS, and Linux. It installs and updates VST3, Audio Unit, and Standalone builds from public GitHub Releases.

[Download the latest release](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest) | [All plugins at alanmarcero.com/plugins](https://alanmarcero.com/plugins)

## Beta status

OpenVST Manager and all plugins in the catalog are in beta. Features and presets change between releases.

![OpenVST Manager library in Light theme](docs/screenshots/library.png)

- Adapts the interface to the current OS: macOS shows `VST3`, `AU`, and `App (.app)`; Windows shows `VST3`, `Standalone (.exe)`, and `.lnk` Desktop shortcuts; Linux shows `VST3`, `Standalone`, and `.desktop` Desktop launchers.
- Sets install formats globally, per group (`Drum`, `Synth`, `FX`), or per plugin directly on the library list.
- Creates multi-resolution `.ico` Desktop shortcuts (`16` to `256 px`, including `64`, `96`, and `128 px`) on Windows and `.desktop` launchers on Linux, globally or per group.
- Groups plugins into collapsible `Drum`, `Synth`, and `FX` sections with `Installed` and `Not Installed` lists, update badges, `ROM required` badges, install sizes, and `1-10` CPU grades (`48 kHz` / `64-sample` ASIO).
- Installs or updates all plugins, one group, one plugin, or a local `.zip` / `.tar.gz` archive, with download cancel, direct Standalone launch, and unmanaged plugin adoption.
- Shows a What's New summary after updates with Markdown copy, plus copy buttons on every release note card.
- Filters by type or category, sorts by CPU, install size, name, or update date, and runs multi-word search across names, types, aliases, formats, and ROM requirements (`rom required`, `ready`).
- Restores or deletes saved backups in Settings, exports and imports portable `openvst-setup.json` manifests across OSes, checks folder writability, refreshes file timestamps for DAW rescans, and rescans disk state on window focus.
- Switches between Light, Dark, and Cyberpunk themes with native titlebar sync and offline cache support.

<details>
<summary>Dark, Cyberpunk, and Installed views</summary>

![Dark theme browsing OpenAM synthesizers](docs/screenshots/dark.png)
![Cyberpunk theme browsing hardware ROM emulators](docs/screenshots/cyberpunk.png)
![Installed plugins view](docs/screenshots/installed.png)

[Cyberpunk studio artwork](public/artwork/cyberpunk-studio.png)
</details>

## Plugin catalog (42 plugins)

Every `OpenAM-*` instrument includes Alan Marcero's default patch banks. Some hardware emulators require user-supplied firmware dumps; check each plugin repository README for ROM setup.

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

These synthesizers include factory banks and need no external ROMs.

| Plugin | Hardware reference | CPU | Install size | Formats | Releases |
| --- | --- | --- | --- | --- | --- |
| `OpenAM-01` | SH-01A (hardware-calibrated IR3109 4-pole ladder, BA662 VCA, fast ORIGINAL & audio-rate ADVANCED LFOs, 64-patch bank, Analog Unison) | 7/10 (15.2%) | 8.5 MB | VST3, AU, Standalone | [OpenAM-01](https://github.com/alanmarcero/OpenAM-01) |
| `OpenAM-08` | JP-08 (hardware-calibrated IR3109 4-pole ladder, BA662 feedback knee, bipolar/unipolar Cross-Mod, fast 6-wave LFO, 64-patch bank, Analog Unison) | 9/10 (22.7%) | 8.5 MB | VST3, AU, Standalone | [OpenAM-08](https://github.com/alanmarcero/OpenAM-08) |
| `OpenAM-SP` | Slim Phatty (100-patch bank, Analog Unison) | 5/10 (6.4%) | 8.6 MB | VST3, AU, Standalone | [OpenAM-SP](https://github.com/alanmarcero/OpenAM-SP) |
| `OpenAM-R2` | Prophet Rev2 / '08 (hardware-calibrated PA397 4-pole ladder, HF GBW Q, swept-cutoff substeps, waveshapers, Pin-6 hard sync, VCA thump & 8-voice tolerances, 128-patch bank, Analog Unison) | 8/10 (21.1%) | 7.7 MB | VST3, AU, Standalone | [OpenAM-R2](https://github.com/alanmarcero/OpenAM-R2) |
| `OpenAM-NL3` | Lead 3 (hardware-calibrated across 256-patch banks, Dual & Analog Unison) | 7/10 (18.9%) | 8.1 MB | VST3, AU, Standalone | [OpenAM-NL3](https://github.com/alanmarcero/OpenAM-NL3) |
| `OpenAM-DM12` | DeepMind 12 (`Alan M Bank A`, `AA1 Classic Analog`, 640 preset slots, Analog Unison, LCD scope) | 7/10 (15.5%) | 11.4 MB | VST3, AU, Standalone | [OpenAM-DM12](https://github.com/alanmarcero/OpenAM-DM12) |
| `OpenAM-ATC1` | ATC-1 (4 filter cartridges, Analog Unison, `Alan M Bank A` + 512 factory patches) | 6/10 (10.5%) | 8.7 MB | VST3, AU, Standalone | [OpenAM-ATC1](https://github.com/alanmarcero/OpenAM-ATC1) |
| `openValkyrie` | 3-oscillator stereo trancegate synth (42 waves, `Fatness`/`VCS`, 27-mode ZDF filter, `'VGRD'` `.fxb`/`.fxp`, 128-patch `Alan M Bank A`, Analog Unison) | 10/10 (24.6%) | 9.3 MB | VST3, AU, Standalone | [openValkyrie](https://github.com/alanmarcero/openValkyrie) |
| `openZeta` | 6-oscillator FFT-bandlimited waveshaping synth (14 shapers, 48-saw `MULTI`, Dual 36 dB `Separation` ZDF filters, `.fxb`/`.fxp`, 128-patch `Alan M Bank A`, Analog Unison) | 6/10 (11.0%) | 9.8 MB | VST3, AU, Standalone | [openZeta](https://github.com/alanmarcero/openZeta) |

### Hardware-level ROM emulators (18)

These plugins run hardware firmware on emulated CPUs and DSPs. `OpenAM-AlphaJuno2`, `OpenAM-CZ1`, `OpenAM-JX8P`, `OpenAM-K3`, `OpenAM-PSS680`, `OpenAM-SQ80`, and `OpenAM-TX81Z` include standalone fallback engines. `OpenAM-VirusClassic` (OS 4.90 Build 061) and `OpenAM-VirusA` (OS 2.80 `v280g`) bundle their firmware. The remaining nine emulators require user-supplied ROM dumps.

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

Each release publishes installers and Ed25519-signed SHA-256 checksums (`SHA256SUMS.txt` and `SHA256SUMS.txt.sig`) on [GitHub Releases](https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest).

| Platform | Architecture | Packages | Requirements |
| --- | --- | --- | --- |
| Windows | `x64` | Setup installer (`.exe`) | Windows 10 or later |
| macOS | Apple Silicon (`arm64`) | Disk image (`.dmg`) and archive (`.zip`) | macOS 13 or later |
| macOS | Intel (`x64`) | Disk image (`.dmg`) and archive (`.zip`) | macOS 13 or later |
| Linux | `x64` | `.AppImage`, Debian package (`.deb`), and `.tar.gz` | 64-bit Linux desktop (GTK 3, NSS, ALSA) |

### Windows

Run `OpenVSTManager-*-win-x64.exe`. The installer is unsigned, so Windows SmartScreen shows a warning. Verify the download source is `alanmarcero/alan-m-OpenVSTManager` before running it.

### macOS

Download `OpenVSTManager-*-mac-arm64.dmg` (Apple Silicon) or `OpenVSTManager-*-mac-x64.dmg` (Intel). Builds are ad-hoc signed and not notarized. Allow first launch in System Settings -> Privacy & Security -> Open Anyway. If macOS reports the app as damaged, verify its hash against `SHA256SUMS.txt` and clear the quarantine attribute:

```sh
xattr -dr com.apple.quarantine '/Applications/OpenVST Manager.app'
```

### Linux

Pick one package format from the latest release:

- AppImage (portable, auto-updatable): `chmod +x OpenVSTManager-*-linux-*.AppImage && ./OpenVSTManager-*-linux-*.AppImage`
- Debian or Ubuntu package: `sudo apt install ./OpenVSTManager-*-linux-*.deb`
- Tarball (`.tar.gz`): extract the archive and run `OpenVST Manager`

## Plugin folders

| System | VST3 default | Audio Units | Standalone default |
| --- | --- | --- | --- |
| macOS | `~/Library/Audio/Plug-Ins/VST3` | `~/Library/Audio/Plug-Ins/Components` | `~/Applications` (or `/Applications`) |
| Windows | `%LOCALAPPDATA%/Programs/Common/VST3` (or `C:\Program Files\Common Files\VST3`) | Not supported | `%LOCALAPPDATA%/Programs/OpenVST Standalone` (or `C:\Program Files\OpenVST Standalone`) |
| Linux | `~/.vst3` (or `/usr/lib/vst3`) | Not supported | `~/.local/bin` (or `/usr/local/bin`) |

Settings picks standard or custom folders. Close your DAW before replacing plugins, then rescan. The manager never requests administrator privileges.

The installer detects unmanaged plugins and asks before replacing or removing them. It checks SHA-256 digests when GitHub provides them, blocks unsafe archive paths or symlinks, verifies compiled binaries, stages replacements with rollback, and recovers interrupted transactions on next launch.

## Build and run

Requirements: Node.js 22.12+ (Node 24 recommended) and Git.

```sh
git clone https://github.com/alanmarcero/alan-m-OpenVSTManager.git
cd alan-m-OpenVSTManager
npm ci
npm start
```

`npm run dev` runs a browser preview. Plugin installation requires Electron.

```sh
npm run check              # core unit tests, TypeScript check, Vite build
npm run check:screenshots  # verify catalog screenshots
npm run sync:screenshots   # refresh public/bundled-screenshots/ from GitHub
npx playwright install chromium
npm run test:ui            # UI, layout, theme, and platform adaptation tests
npm run test:desktop       # live Electron install/remove smoke test and screenshots
npm run dist:mac           # macOS arm64 + x64 DMGs and ZIPs
npm run dist:mac:arm64     # macOS arm64 DMG and ZIP
npm run dist:mac:x64       # macOS x64 DMG and ZIP
npm run dist:win           # Windows x64 setup EXE
npm run dist:linux         # Linux AppImage, .deb, and .tar.gz
```

On Debian or Ubuntu, install Electron libraries before running `npm run dist:linux`:

```sh
sudo apt-get install libgtk-3-0t64 libnss3 libasound2t64 libgbm1 libxss1 libxtst6 libfuse2t64
```

If an AppImage cannot mount, pass `--appimage-extract-and-run` or use the `.tar.gz` archive.

## Command line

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

Pass `--data-dir /absolute/path` to isolate settings and receipts. Do not run the CLI and desktop app against the same data folder at the same time.

User data locations:
- macOS: `~/Library/Application Support/OpenVST Manager`
- Windows: `%APPDATA%/OpenVST Manager`
- Linux: `$XDG_CONFIG_HOME/OpenVST Manager` (`~/.config/OpenVST Manager`)

## Releases and catalog

GitHub Actions runs unit tests, TypeScript and Vite builds, screenshot checks, and Playwright UI tests on every push to `main` and pull request. Tagging `v*` runs parallel packaging jobs for Windows (`windows-latest`), macOS `arm64`, macOS `x64`, and Linux (`ubuntu-24.04`), verifies packaged binaries and architectures, signs `SHA256SUMS.txt` with Ed25519, and publishes all assets to the GitHub Release. Plugin release records appear in [the plugin release audit](docs/plugin-release-audit.md).

`catalog.json` ships in the app and refreshes from `main`. Each entry points to a public repository under `github.com/alanmarcero/` and fetches up to 100 releases.

## Credits

The install workflow follows [The Usual Suspects Plugin Manager](https://theusualsuspects.io/downloads/plugin-manager) ([Gearmulator source](https://github.com/dsp56300/gearmulator/tree/main/source/framework/tools/installer)). Code and graphics are independent. See [third-party credits](THIRD_PARTY.md) and [artwork prompts](assets/ARTWORK.md). OpenVST Manager uses the MIT license; individual plugins keep their own licenses.
