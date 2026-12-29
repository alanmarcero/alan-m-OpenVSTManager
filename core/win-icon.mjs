import fs from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const RT_ICON = 3;
const RT_GROUP_ICON = 14;
const MAX_RESOURCE_ENTRIES = 512;
const MAX_ICON_BYTES = 4 * 1024 * 1024;
const MAX_ICON_EXE_BYTES = 128 * 1024 * 1024;
const SAFE_PLUGIN_ID = /^[a-z0-9][a-z0-9._-]{0,100}$/i;

export const WINDOWS_ICON_SIZES = [16, 24, 32, 40, 48, 64, 96, 128, 256];
export const REQUIRED_LARGE_ICON_SIZES = [64, 96, 128];

export function encodeIco(frames) {
  if (!Array.isArray(frames) || !frames.length) {
    throw new Error('At least one icon frame is required');
  }
  const headerSize = 6 + frames.length * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  const offsets = frames.reduce((acc, frame) => {
    const nextOffset = acc.cursor;
    return { cursor: nextOffset + frame.data.length, list: [...acc.list, nextOffset] };
  }, { cursor: headerSize, list: [] }).list;

  frames.forEach((frame, index) => {
    const size = frame.size;
    if (!Number.isInteger(size) || size < 1 || size > 256 || !Buffer.isBuffer(frame.data) || !frame.data.length) {
      throw new Error('Invalid ICO frame');
    }
    const pos = 6 + index * 16;
    const dimByte = size === 256 ? 0 : size;
    header[pos] = dimByte;
    header[pos + 1] = dimByte;
    header[pos + 2] = 0;
    header[pos + 3] = 0;
    header.writeUInt16LE(1, pos + 4);
    header.writeUInt16LE(32, pos + 6);
    header.writeUInt32LE(frame.data.length, pos + 8);
    header.writeUInt32LE(offsets[index], pos + 12);
  });

  return Buffer.concat([header, ...frames.map((frame) => frame.data)]);
}

function readResourceEntries(peBuffer, rsrcFileOffset, dirRelativeOffset) {
  const offset = rsrcFileOffset + dirRelativeOffset;
  if (offset < 0 || offset + 16 > peBuffer.length) return [];
  const namedCount = peBuffer.readUInt16LE(offset + 12);
  const idCount = peBuffer.readUInt16LE(offset + 14);
  const total = Math.min(namedCount + idCount, MAX_RESOURCE_ENTRIES);
  const entryStart = offset + 16;
  if (entryStart + total * 8 > peBuffer.length) return [];
  return Array.from({ length: total }, (_, index) => {
    const pos = entryStart + index * 8;
    const rawName = peBuffer.readUInt32LE(pos);
    const rawOffset = peBuffer.readUInt32LE(pos + 4);
    return {
      isNamed: (rawName & 0x80000000) !== 0,
      id: rawName & 0x7fffffff,
      isDir: (rawOffset & 0x80000000) !== 0,
      offset: rawOffset & 0x7fffffff,
    };
  });
}

export function inspectPePrimaryIcon(peBuffer) {
  if (!Buffer.isBuffer(peBuffer) || peBuffer.length < 0x40 || peBuffer.readUInt16LE(0) !== 0x5a4d) {
    return null;
  }

  // Locate PE header and optional header resource directory RVA.
  const peOffset = peBuffer.readUInt32LE(0x3c);
  if (peOffset + 24 > peBuffer.length || peBuffer.readUInt32LE(peOffset) !== 0x00004550) return null;
  const numberOfSections = peBuffer.readUInt16LE(peOffset + 6);
  const optionalHeaderSize = peBuffer.readUInt16LE(peOffset + 20);
  const optionalOffset = peOffset + 24;
  if (optionalOffset + optionalHeaderSize > peBuffer.length || optionalHeaderSize < 112) return null;
  const magic = peBuffer.readUInt16LE(optionalOffset);
  if (magic !== 0x10b && magic !== 0x20b) return null;
  const dataDirOffset = magic === 0x20b ? optionalOffset + 112 : optionalOffset + 96;
  if (dataDirOffset + 24 > peBuffer.length) return null;
  const rsrcRva = peBuffer.readUInt32LE(dataDirOffset + 16);
  const rsrcSize = peBuffer.readUInt32LE(dataDirOffset + 20);
  if (!rsrcRva || !rsrcSize) return null;

  const sectionTableOffset = optionalOffset + optionalHeaderSize;
  if (sectionTableOffset + numberOfSections * 40 > peBuffer.length) return null;
  const sections = Array.from({ length: numberOfSections }, (_, index) => {
    const pos = sectionTableOffset + index * 40;
    const virtualSize = peBuffer.readUInt32LE(pos + 8);
    const virtualAddress = peBuffer.readUInt32LE(pos + 12);
    const sizeOfRawData = peBuffer.readUInt32LE(pos + 16);
    const pointerToRawData = peBuffer.readUInt32LE(pos + 20);
    return { virtualAddress, pointerToRawData, span: Math.max(virtualSize, sizeOfRawData) };
  });

  const rsrcSection = sections.find((sec) => rsrcRva >= sec.virtualAddress && rsrcRva < sec.virtualAddress + sec.span);
  if (!rsrcSection) return null;
  const rsrcFileOffset = rsrcRva - rsrcSection.virtualAddress + rsrcSection.pointerToRawData;

  // Read RT_GROUP_ICON (first icon group = iconIndex 0) and RT_ICON tables.
  const rootEntries = readResourceEntries(peBuffer, rsrcFileOffset, 0);
  const groupType = rootEntries.find((entry) => !entry.isNamed && entry.id === RT_GROUP_ICON && entry.isDir);
  const iconType = rootEntries.find((entry) => !entry.isNamed && entry.id === RT_ICON && entry.isDir);
  if (!groupType || !iconType) return null;

  const firstGroup = readResourceEntries(peBuffer, rsrcFileOffset, groupType.offset)[0];
  if (!firstGroup || !firstGroup.isDir) return null;
  const groupLeaf = readResourceEntries(peBuffer, rsrcFileOffset, firstGroup.offset)[0];
  if (!groupLeaf || groupLeaf.isDir) return null;
  const groupDataEntry = rsrcFileOffset + groupLeaf.offset;
  if (groupDataEntry < 0 || groupDataEntry + 16 > peBuffer.length) return null;
  const groupDataRva = peBuffer.readUInt32LE(groupDataEntry);
  const groupDataSize = peBuffer.readUInt32LE(groupDataEntry + 4);
  if (groupDataSize < 6 || groupDataSize > MAX_ICON_BYTES) return null;
  const groupSection = sections.find((sec) => groupDataRva >= sec.virtualAddress && groupDataRva < sec.virtualAddress + sec.span);
  if (!groupSection) return null;
  const groupFileOffset = groupDataRva - groupSection.virtualAddress + groupSection.pointerToRawData;
  if (groupFileOffset < 0 || groupFileOffset + groupDataSize > peBuffer.length) return null;
  const groupData = peBuffer.subarray(groupFileOffset, groupFileOffset + groupDataSize);
  if (groupData.readUInt16LE(2) !== 1) return null;

  const count = groupData.readUInt16LE(4);
  if (!count || 6 + count * 14 > groupData.length) return null;
  const iconEntries = Array.from({ length: count }, (_, index) => {
    const pos = 6 + index * 14;
    const width = groupData[pos] || 256;
    const height = groupData[pos + 1] || 256;
    const resourceId = groupData.readUInt16LE(pos + 12);
    return { size: Math.max(width, height), width, height, resourceId };
  });

  const sizes = [...new Set(iconEntries.map((entry) => entry.size))].sort((a, b) => a - b);
  const hasRequiredLargeSizes = REQUIRED_LARGE_ICON_SIZES.every((size) => sizes.includes(size));
  const largest = iconEntries.reduce((best, entry) => (entry.size > best.size ? entry : best), iconEntries[0]);
  const emptyResult = { sizes, hasRequiredLargeSizes, largestSize: largest.size, imageData: null, isPng: false };

  const rtIcons = readResourceEntries(peBuffer, rsrcFileOffset, iconType.offset);
  const largestIconEntry = rtIcons.find((entry) => !entry.isNamed && entry.id === largest.resourceId);
  if (!largestIconEntry || !largestIconEntry.isDir) return emptyResult;
  const iconLeaf = readResourceEntries(peBuffer, rsrcFileOffset, largestIconEntry.offset)[0];
  if (!iconLeaf || iconLeaf.isDir) return emptyResult;
  const iconDataEntry = rsrcFileOffset + iconLeaf.offset;
  if (iconDataEntry < 0 || iconDataEntry + 16 > peBuffer.length) return emptyResult;
  const iconDataRva = peBuffer.readUInt32LE(iconDataEntry);
  const iconDataSize = peBuffer.readUInt32LE(iconDataEntry + 4);
  if (iconDataSize === 0 || iconDataSize > MAX_ICON_BYTES) return emptyResult;
  const iconSection = sections.find((sec) => iconDataRva >= sec.virtualAddress && iconDataRva < sec.virtualAddress + sec.span);
  if (!iconSection) return emptyResult;
  const iconFileOffset = iconDataRva - iconSection.virtualAddress + iconSection.pointerToRawData;
  if (iconFileOffset < 0 || iconFileOffset + iconDataSize > peBuffer.length) return emptyResult;
  const imageData = peBuffer.subarray(iconFileOffset, iconFileOffset + iconDataSize);
  const isPng = imageData.length >= 8 && imageData.subarray(0, 8).equals(PNG_SIGNATURE);

  return {
    sizes,
    hasRequiredLargeSizes,
    largestSize: largest.size,
    imageData,
    isPng,
  };
}

export async function removeCachedShortcutIcons(pluginId, iconCacheDir, keepFilename = null) {
  if (!iconCacheDir || typeof pluginId !== 'string' || !SAFE_PLUGIN_ID.test(pluginId)) return;
  const prefix = `${pluginId}-`;
  const entries = await fs.readdir(iconCacheDir).catch(() => []);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(prefix) && name.endsWith('.ico') && name !== keepFilename)
      .map((name) => fs.rm(path.join(iconCacheDir, name), { force: true }).catch(() => {}))
  );
}

// Materializes a multi-resolution .ico when an .exe lacks 64/96/128px frames so
// Windows Large Icons (96px) do not upscale the 48px bitmap 2x.
export async function resolveShortcutIcon({ pluginId, targetPath, iconCacheDir, buildShortcutIcon }) {
  if (!iconCacheDir || typeof buildShortcutIcon !== 'function') return targetPath;
  if (typeof pluginId !== 'string' || !SAFE_PLUGIN_ID.test(pluginId)) return targetPath;
  try {
    const targetInfo = await fs.lstat(targetPath, { bigint: true }).catch(() => null);
    if (!targetInfo || targetInfo.isSymbolicLink() || !targetInfo.isFile() || targetInfo.size === 0n || targetInfo.size > BigInt(MAX_ICON_EXE_BYTES)) {
      return targetPath;
    }
    const iconInfo = inspectPePrimaryIcon(await fs.readFile(targetPath));
    if (!iconInfo) return targetPath;
    if (iconInfo.hasRequiredLargeSizes) {
      await removeCachedShortcutIcons(pluginId, iconCacheDir);
      return targetPath;
    }
    if (!iconInfo.isPng || iconInfo.largestSize < 128 || !iconInfo.imageData) return targetPath;
    const digest = createHash('sha256').update(iconInfo.imageData).digest('hex').slice(0, 12);
    const filename = `${pluginId}-${digest}.ico`;
    const cachedPath = path.join(iconCacheDir, filename);
    const cachedExists = await fs.lstat(cachedPath).then((info) => info.isFile() && !info.isSymbolicLink()).catch(() => false);
    if (!cachedExists) {
      const icoBuffer = await buildShortcutIcon(iconInfo.imageData, WINDOWS_ICON_SIZES);
      if (!Buffer.isBuffer(icoBuffer) || !icoBuffer.length) return targetPath;
      await fs.mkdir(iconCacheDir, { recursive: true });
      const temporary = path.join(iconCacheDir, `.${filename}-${randomUUID()}.tmp`);
      try {
        await fs.writeFile(temporary, icoBuffer);
        await fs.rename(temporary, cachedPath);
      } finally {
        await fs.rm(temporary, { force: true }).catch(() => {});
      }
      await removeCachedShortcutIcons(pluginId, iconCacheDir, filename);
    }
    return cachedPath;
  } catch {
    return targetPath;
  }
}
