import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  REQUIRED_LARGE_ICON_SIZES,
  WINDOWS_ICON_SIZES,
  encodeIco,
  inspectPePrimaryIcon,
  removeCachedShortcutIcons,
  resolveShortcutIcon,
} from '../core/win-icon.mjs';
import { createDesktopShortcuts } from '../core/installer.mjs';

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Builds a minimal PE32+ buffer with a single .rsrc section containing RT_GROUP_ICON + RT_ICON.
function buildSyntheticPe({ sizes, payload }) {
  const peOffset = 0x80;
  const optHeaderSize = 0xf0;
  const sectionTableOffset = peOffset + 24 + optHeaderSize;
  const rsrcFileOffset = 0x200;
  const rsrcRva = 0x1000;

  const groupBytes = Buffer.alloc(6 + sizes.length * 14);
  groupBytes.writeUInt16LE(0, 0);
  groupBytes.writeUInt16LE(1, 2);
  groupBytes.writeUInt16LE(sizes.length, 4);
  sizes.forEach((size, index) => {
    const pos = 6 + index * 14;
    const dim = size === 256 ? 0 : size;
    groupBytes[pos] = dim;
    groupBytes[pos + 1] = dim;
    groupBytes.writeUInt16LE(1, pos + 4);
    groupBytes.writeUInt16LE(32, pos + 6);
    groupBytes.writeUInt32LE(payload.length, pos + 8);
    groupBytes.writeUInt16LE(index + 1, pos + 12);
  });

  // Resource tree layout inside .rsrc:
  // 0x000: root dir (2 entries: RT_ICON=3, RT_GROUP_ICON=14)
  // 0x020: icon type dir (N entries)
  // 0x020 + 16 + N*8: group type dir (1 entry: id=1)
  // followed by language dirs, data entries, groupBytes, and payload.
  const iconTypeDirOff = 0x20;
  const groupTypeDirOff = iconTypeDirOff + 16 + sizes.length * 8;
  const iconLangBaseOff = groupTypeDirOff + 24;
  const groupLangOff = iconLangBaseOff + sizes.length * 24;
  const iconDataBaseOff = groupLangOff + 24;
  const groupDataEntryOff = iconDataBaseOff + sizes.length * 16;
  const groupPayloadOff = groupDataEntryOff + 16;
  const iconPayloadOff = groupPayloadOff + groupBytes.length;
  const rsrcSize = iconPayloadOff + payload.length;

  const pe = Buffer.alloc(rsrcFileOffset + rsrcSize);
  pe.writeUInt16LE(0x5a4d, 0);
  pe.writeUInt32LE(peOffset, 0x3c);
  pe.writeUInt32LE(0x00004550, peOffset);
  pe.writeUInt16LE(1, peOffset + 6);
  pe.writeUInt16LE(optHeaderSize, peOffset + 20);
  pe.writeUInt16LE(0x20b, peOffset + 24);
  pe.writeUInt32LE(rsrcRva, peOffset + 24 + 112 + 16);
  pe.writeUInt32LE(rsrcSize, peOffset + 24 + 112 + 20);

  pe.writeUInt32LE(rsrcSize, sectionTableOffset + 8);
  pe.writeUInt32LE(rsrcRva, sectionTableOffset + 12);
  pe.writeUInt32LE(rsrcSize, sectionTableOffset + 16);
  pe.writeUInt32LE(rsrcFileOffset, sectionTableOffset + 20);

  // Root directory: RT_ICON (3) and RT_GROUP_ICON (14)
  pe.writeUInt16LE(2, rsrcFileOffset + 14);
  pe.writeUInt32LE(3, rsrcFileOffset + 16);
  pe.writeUInt32LE((0x80000000 | iconTypeDirOff) >>> 0, rsrcFileOffset + 20);
  pe.writeUInt32LE(14, rsrcFileOffset + 24);
  pe.writeUInt32LE((0x80000000 | groupTypeDirOff) >>> 0, rsrcFileOffset + 28);

  // RT_ICON directory
  pe.writeUInt16LE(sizes.length, rsrcFileOffset + iconTypeDirOff + 14);
  sizes.forEach((_, index) => {
    const entryPos = rsrcFileOffset + iconTypeDirOff + 16 + index * 8;
    const langOff = iconLangBaseOff + index * 24;
    const dataOff = iconDataBaseOff + index * 16;
    pe.writeUInt32LE(index + 1, entryPos);
    pe.writeUInt32LE((0x80000000 | langOff) >>> 0, entryPos + 4);
    pe.writeUInt16LE(1, rsrcFileOffset + langOff + 14);
    pe.writeUInt32LE(0x0409, rsrcFileOffset + langOff + 16);
    pe.writeUInt32LE(dataOff, rsrcFileOffset + langOff + 20);
    pe.writeUInt32LE(rsrcRva + iconPayloadOff, rsrcFileOffset + dataOff);
    pe.writeUInt32LE(payload.length, rsrcFileOffset + dataOff + 4);
  });

  // RT_GROUP_ICON directory
  pe.writeUInt16LE(1, rsrcFileOffset + groupTypeDirOff + 14);
  pe.writeUInt32LE(1, rsrcFileOffset + groupTypeDirOff + 16);
  pe.writeUInt32LE((0x80000000 | groupLangOff) >>> 0, rsrcFileOffset + groupTypeDirOff + 20);
  pe.writeUInt16LE(1, rsrcFileOffset + groupLangOff + 14);
  pe.writeUInt32LE(0x0409, rsrcFileOffset + groupLangOff + 16);
  pe.writeUInt32LE(groupDataEntryOff, rsrcFileOffset + groupLangOff + 20);
  pe.writeUInt32LE(rsrcRva + groupPayloadOff, rsrcFileOffset + groupDataEntryOff);
  pe.writeUInt32LE(groupBytes.length, rsrcFileOffset + groupDataEntryOff + 4);

  groupBytes.copy(pe, rsrcFileOffset + groupPayloadOff);
  payload.copy(pe, rsrcFileOffset + iconPayloadOff);
  return pe;
}

test('encodeIco writes valid ICO directory headers including 256px zero-byte convention', () => {
  const frame16 = Buffer.concat([PNG_HEADER, Buffer.from('small')]);
  const frame256 = Buffer.concat([PNG_HEADER, Buffer.from('large-icon-payload')]);
  const ico = encodeIco([
    { size: 16, data: frame16 },
    { size: 256, data: frame256 },
  ]);

  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 2);
  assert.equal(ico[6], 16);
  assert.equal(ico[7], 16);
  assert.equal(ico.readUInt32LE(14), frame16.length);
  assert.equal(ico.readUInt32LE(18), 38);
  assert.equal(ico[22], 0);
  assert.equal(ico[23], 0);
  assert.equal(ico.readUInt32LE(30), frame256.length);
  assert.equal(ico.readUInt32LE(34), 38 + frame16.length);
  assert.deepEqual(ico.subarray(38, 38 + frame16.length), frame16);
  assert.deepEqual(ico.subarray(38 + frame16.length), frame256);
  assert.throws(() => encodeIco([]), /At least one icon frame/);
});

test('bundled assets/icon.ico embeds all Windows shell icon sizes', async () => {
  const ico = await readFile(new URL('../assets/icon.ico', import.meta.url));
  const count = ico.readUInt16LE(4);
  const sizes = Array.from({ length: count }, (_, index) => ico[6 + index * 16] || 256);

  assert.deepEqual(sizes, WINDOWS_ICON_SIZES);
  assert.ok(REQUIRED_LARGE_ICON_SIZES.every((size) => sizes.includes(size)));
});

test('inspectPePrimaryIcon detects missing intermediate large sizes and extracts 256px PNG', () => {
  const pngPayload = Buffer.concat([PNG_HEADER, Buffer.from('fake-256-png')]);
  const jucePe = buildSyntheticPe({ sizes: [16, 32, 48, 256], payload: pngPayload });
  const completePe = buildSyntheticPe({ sizes: WINDOWS_ICON_SIZES, payload: pngPayload });

  const juceInfo = inspectPePrimaryIcon(jucePe);
  assert.deepEqual(juceInfo.sizes, [16, 32, 48, 256]);
  assert.equal(juceInfo.hasRequiredLargeSizes, false);
  assert.equal(juceInfo.largestSize, 256);
  assert.equal(juceInfo.isPng, true);
  assert.deepEqual(juceInfo.imageData, pngPayload);

  const completeInfo = inspectPePrimaryIcon(completePe);
  assert.deepEqual(completeInfo.sizes, WINDOWS_ICON_SIZES);
  assert.equal(completeInfo.hasRequiredLargeSizes, true);

  assert.equal(inspectPePrimaryIcon(Buffer.from('not-a-pe')), null);
});

test('resolveShortcutIcon builds cached multi-res ICO, prunes stale hashes, and skips complete EXEs', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'openvst-win-icon-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const iconCacheDir = path.join(root, 'shortcut-icons');
  const exePath = path.join(root, 'OpenAM-Test.exe');
  const pngV1 = Buffer.concat([PNG_HEADER, Buffer.from('icon-v1')]);
  const pngV2 = Buffer.concat([PNG_HEADER, Buffer.from('icon-v2')]);
  const receivedSizes = [];
  const buildShortcutIcon = (pngBuffer, sizes) => {
    receivedSizes.push(sizes);
    return encodeIco(sizes.map((size) => ({ size, data: pngBuffer })));
  };

  await writeFile(exePath, buildSyntheticPe({ sizes: [16, 32, 48, 256], payload: pngV1 }));
  const firstIcon = await resolveShortcutIcon({ pluginId: 'OpenAM-Test', targetPath: exePath, iconCacheDir, buildShortcutIcon });
  assert.ok(firstIcon.startsWith(iconCacheDir));
  assert.ok(firstIcon.endsWith('.ico'));
  assert.deepEqual(receivedSizes, [WINDOWS_ICON_SIZES]);

  // Second call reuses the exact cached file without rebuilding.
  const cachedIcon = await resolveShortcutIcon({ pluginId: 'OpenAM-Test', targetPath: exePath, iconCacheDir, buildShortcutIcon });
  assert.equal(cachedIcon, firstIcon);
  assert.equal(receivedSizes.length, 1);

  // Updating the embedded icon writes a new hashed .ico and removes the old hash.
  await writeFile(exePath, buildSyntheticPe({ sizes: [16, 32, 48, 256], payload: pngV2 }));
  const updatedIcon = await resolveShortcutIcon({ pluginId: 'OpenAM-Test', targetPath: exePath, iconCacheDir, buildShortcutIcon });
  assert.notEqual(updatedIcon, firstIcon);
  assert.deepEqual(await readdir(iconCacheDir), [path.basename(updatedIcon)]);

  // When the EXE natively embeds 64/96/128px icons, fall back to the EXE and remove cached ICOs.
  await writeFile(exePath, buildSyntheticPe({ sizes: WINDOWS_ICON_SIZES, payload: pngV2 }));
  const nativeIcon = await resolveShortcutIcon({ pluginId: 'OpenAM-Test', targetPath: exePath, iconCacheDir, buildShortcutIcon });
  assert.equal(nativeIcon, exePath);
  assert.deepEqual(await readdir(iconCacheDir), []);

  await removeCachedShortcutIcons('OpenAM-Test', iconCacheDir);
});

test('createDesktopShortcuts upgrades existing low-res shortcuts without creating missing ones and cleans cached ICOs on remove', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'openvst-shortcut-icons-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const desktopDir = path.join(root, 'Desktop');
  const iconCacheDir = path.join(root, 'shortcut-icons');
  const standaloneDir = path.join(root, 'Standalone');
  const exePath = path.join(standaloneDir, 'OpenAM-R2.exe');
  await mkdir(standaloneDir, { recursive: true });
  await mkdir(desktopDir, { recursive: true });
  const pngPayload = Buffer.concat([PNG_HEADER, Buffer.from('r2-icon-256')]);
  await writeFile(exePath, buildSyntheticPe({ sizes: [16, 32, 48, 256], payload: pngPayload }));

  const plugin = { id: 'OpenAM-R2', name: 'OpenAM-R2', bundleNames: { Standalone: 'OpenAM-R2' } };
  const written = new Map();
  const shortcuts = createDesktopShortcuts({
    desktopDir,
    iconCacheDir,
    buildShortcutIcon: (png, sizes) => encodeIco(sizes.map((size) => ({ size, data: png }))),
    writeShortcut: (shortcutPath, options) => {
      written.set(shortcutPath, options);
      return true;
    },
    readShortcut: (shortcutPath) => written.get(shortcutPath),
  });

  // Missing shortcut is never created by upgradeExisting.
  assert.equal(await shortcuts.upgradeExisting({ plugin, targetPath: exePath }), false);
  assert.equal(written.size, 0);

  // Existing shortcut pointing directly at a 4-size JUCE EXE upgrades to a multi-res cached .ico.
  const shortcutPath = path.join(desktopDir, 'OpenAM-R2.lnk');
  await writeFile(shortcutPath, 'existing-lnk');
  written.set(shortcutPath, { target: path.resolve(exePath), icon: path.resolve(exePath), iconIndex: 0 });
  assert.equal(await shortcuts.upgradeExisting({ plugin, targetPath: exePath }), true);
  const upgraded = written.get(shortcutPath);
  assert.ok(upgraded.icon.startsWith(iconCacheDir));
  assert.ok(upgraded.icon.endsWith('.ico'));

  // Repeating upgradeExisting when already pointing at the valid cached .ico is a no-op.
  assert.equal(await shortcuts.upgradeExisting({ plugin, targetPath: exePath }), false);

  // Removing the shortcut also deletes cached .ico files for that plugin.
  assert.equal(await shortcuts.remove({ plugin, targetPath: exePath }), true);
  assert.deepEqual(await readdir(iconCacheDir), []);
});
