import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32, createGunzip } from 'node:zlib';
import yauzl from 'yauzl';

const DEFAULT_LIMITS = { maxEntries: 20_000, maxTotalBytes: 2 * 1024 ** 3, maxFileBytes: 1024 ** 3 };

function entryPath(name) {
  if (!name || /[\\\x00-\x1f:<>"|?*]/.test(name) || name.startsWith('/')) {
    throw new Error(`Unsafe archive path: ${JSON.stringify(name)}`);
  }
  const segments = name.replace(/\/$/, '').split('/');
  if (segments.some((part) => !part || part === '.' || part === '..' || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) {
    throw new Error(`Unsafe archive path: ${JSON.stringify(name)}`);
  }
  return segments;
}

async function safeDirectory(root, segments) {
  let current = root;
  for (const segment of segments) {
    current = path.join(current, segment);
    await fs.mkdir(current, { mode: 0o755 }).catch((error) => { if (error.code !== 'EEXIST') throw error; });
    const info = await fs.lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink() || await fs.realpath(current) !== current) {
      throw new Error(`Unsafe archive directory or symlink: ${current}`);
    }
  }
  return current;
}

export function recordSeenSegments(seen, segments, directory, displayName) {
  segments.forEach((_, index) => {
    const spelling = segments.slice(0, index + 1).join('/');
    const key = spelling.normalize('NFC').toLowerCase();
    const isDirectory = index < segments.length - 1 || directory;
    const previous = seen.get(key);
    if (previous && (previous.spelling !== spelling || previous.directory !== isDirectory || (!isDirectory && index === segments.length - 1))) {
      throw new Error(`Archive contains duplicate paths or a case collision: ${displayName}`);
    }
    seen.set(key, { spelling, directory: isDirectory });
  });
}

// Extract ZIP and .tar.gz archives without following links, overwriting files, or trusting declared sizes.
export async function extractArchive(archivePath, destination, { limits = {} } = {}) {
  const bounds = { ...DEFAULT_LIMITS, ...limits };
  if (Object.values(bounds).some((value) => !Number.isSafeInteger(value) || value < 1)) throw new Error('Invalid archive limits');
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  if ((await fs.lstat(destination)).isSymbolicLink()) throw new Error('Unsafe extraction destination symlink');
  const root = await fs.realpath(destination);
  const magic = Buffer.alloc(2);
  const probe = await fs.open(archivePath, 'r');
  try {
    await probe.read(magic, 0, 2, 0);
  } finally {
    await probe.close();
  }
  const seen = new Map();
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    const tar = {
      buffer: Buffer.alloc(0),
      totalBytes: 0,
      entryCount: 0,
      pendingName: null,
      paxPath: null,
      currentStream: null,
      remaining: 0,
      pad: 0,
    };
    const consumeTar = async () => {
      if (tar.currentStream) {
        if (tar.remaining > 0) {
          if (!tar.buffer.length) return;
          const take = Math.min(tar.remaining, tar.buffer.length);
          const slice = tar.buffer.subarray(0, take);
          tar.buffer = tar.buffer.subarray(take);
          tar.remaining -= take;
          await new Promise((resolve, reject) => {
            const stream = tar.currentStream;
            const onError = (err) => { stream.off('drain', onDrain); reject(err); };
            const onDrain = () => { stream.off('error', onError); resolve(); };
            stream.once('error', onError);
            if (stream.write(slice)) {
              stream.off('error', onError);
              resolve();
              return;
            }
            stream.once('drain', onDrain);
          });
        }
        if (tar.remaining === 0) {
          const stream = tar.currentStream;
          tar.currentStream = null;
          await new Promise((resolve, reject) => {
            stream.end((err) => {
              if (err) { reject(err); return; }
              resolve();
            });
          });
        }
        return consumeTar();
      }
      if (tar.pad > 0) {
        if (tar.buffer.length < tar.pad) return;
        tar.buffer = tar.buffer.subarray(tar.pad);
        tar.pad = 0;
        return consumeTar();
      }
      if (tar.buffer.length < 512) return;
      const header = tar.buffer.subarray(0, 512);
      if (header.every((byte) => byte === 0)) {
        tar.buffer = tar.buffer.subarray(512);
        return consumeTar();
      }
      const declaredSum = Number.parseInt(header.subarray(148, 156).toString('ascii').replace(/\0.*$/, '').trim(), 8);
      const actualSum = header.reduce((sum, byte, idx) => sum + (idx >= 148 && idx < 156 ? 0x20 : byte), 0);
      if (!Number.isFinite(declaredSum) || declaredSum !== actualSum) throw new Error('Archive file checksum or size mismatch');
      const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
      const size = Number.parseInt(sizeText || '0', 8);
      if (!Number.isSafeInteger(size) || size < 0) throw new Error('Invalid archive entry size');
      const modeText = header.subarray(100, 108).toString('ascii').replace(/\0.*$/, '').trim();
      const mode = Number.parseInt(modeText || '644', 8);
      const rawTypeChar = String.fromCharCode(header[156]);
      const typeFlag = header[156] === 0 ? '0' : rawTypeChar;
      const blockPad = (512 - (size % 512)) % 512;
      if (typeFlag === 'L' || typeFlag === 'x' || typeFlag === 'g') {
        if (size > 65536) throw new Error('Archive size limit exceeded');
        if (tar.buffer.length < 512 + size + blockPad) return;
        const metaText = tar.buffer.subarray(512, 512 + size).toString('utf8');
        tar.buffer = tar.buffer.subarray(512 + size + blockPad);
        if (typeFlag === 'L') tar.pendingName = metaText.replace(/\0+$/, '');
        if (typeFlag === 'x') {
          const paxLine = metaText.split('\n').find((line) => /^\d+ path=/.test(line));
          if (paxLine) tar.paxPath = paxLine.replace(/^\d+ path=/, '');
        }
        return consumeTar();
      }
      tar.buffer = tar.buffer.subarray(512);
      if (typeFlag !== '0' && typeFlag !== '5') throw new Error('Archive contains a symlink or special file type');
      const baseName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
      const isUstar = header.subarray(257, 262).toString('ascii') === 'ustar';
      const ustarPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
      const prefix = isUstar ? ustarPrefix : '';
      const headerName = prefix ? `${prefix}/${baseName}` : baseName;
      const rawName = tar.paxPath ?? tar.pendingName ?? headerName;
      tar.paxPath = null;
      tar.pendingName = null;
      const strippedName = rawName.slice(2);
      const cleanedName = rawName.startsWith('./') ? strippedName : rawName;
      const isRootDot = (cleanedName === '' || cleanedName === '.') && typeFlag === '5' && size === 0;
      if (isRootDot) return consumeTar();
      tar.entryCount += 1;
      if (tar.entryCount > bounds.maxEntries) throw new Error('Archive entry limit exceeded');
      const directory = typeFlag === '5' || cleanedName.endsWith('/');
      if (directory && size !== 0) throw new Error('Archive directory contains unexpected data');
      if (size > bounds.maxFileBytes || tar.totalBytes + size > bounds.maxTotalBytes) throw new Error('Archive size limit exceeded');
      tar.totalBytes += size;
      const segments = entryPath(cleanedName);
      recordSeenSegments(seen, segments, directory, rawName);
      if (directory) {
        await safeDirectory(root, segments);
        return consumeTar();
      }
      const parent = await safeDirectory(root, segments.slice(0, -1));
      const target = path.join(parent, segments.at(-1));
      const fileMode = (mode & 0o111) ? 0o755 : 0o644;
      tar.currentStream = createWriteStream(target, { flags: 'wx', mode: fileMode });
      tar.remaining = size;
      tar.pad = blockPad;
      return consumeTar();
    };
    const tarSink = new Writable({
      write(chunk, _encoding, callback) {
        const combined = Buffer.concat([tar.buffer, chunk]);
        tar.buffer = tar.buffer.length ? combined : chunk;
        consumeTar().then(() => callback(), callback);
      },
      final(callback) {
        if (tar.currentStream || tar.remaining > 0 || tar.buffer.some((byte) => byte !== 0)) {
          if (tar.currentStream) tar.currentStream.destroy();
          callback(new Error('Archive file checksum or size mismatch'));
          return;
        }
        callback();
      },
    });
    try {
      await pipeline(createReadStream(archivePath), createGunzip(), tarSink);
    } finally {
      if (tar.currentStream) tar.currentStream.destroy();
    }
    return root;
  }
  const zip = await new Promise((resolve, reject) => yauzl.open(archivePath, {
    lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: false,
  }, (error, value) => error ? reject(error) : resolve(value)));
  let totalBytes = 0, entryCount = 0;
  try {
    if (zip.entryCount > bounds.maxEntries) throw new Error('Archive entry limit exceeded');
    await new Promise((resolve, reject) => {
      zip.on('error', reject);
      zip.on('end', resolve);
      zip.on('entry', (entry) => {
        (async () => {
          if (++entryCount > bounds.maxEntries) throw new Error('Archive entry limit exceeded');
          const segments = entryPath(entry.fileName);
          const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
          const type = mode & 0o170000;
          const directory = entry.fileName.endsWith('/');
          if (type !== 0 && type !== 0o100000 && type !== 0o040000) throw new Error('Archive contains a symlink or special file type');
          if ((type === 0o040000 && !directory) || (type === 0o100000 && directory)) throw new Error('Archive file type does not match its path');
          if (entry.generalPurposeBitFlag & 1) throw new Error('Encrypted archives are unsupported');
          recordSeenSegments(seen, segments, directory, entry.fileName);
          if (entry.uncompressedSize > bounds.maxFileBytes || totalBytes + entry.uncompressedSize > bounds.maxTotalBytes) throw new Error('Archive size limit exceeded');
          if (directory) {
            if (entry.uncompressedSize !== 0) throw new Error('Archive directory contains unexpected data');
            await safeDirectory(root, segments);
          } else {
            const parent = await safeDirectory(root, segments.slice(0, -1));
            const target = path.join(parent, segments.at(-1));
            const source = await new Promise((res, rej) => zip.openReadStream(entry, (error, stream) => error ? rej(error) : res(stream)));
            let fileBytes = 0, checksum = 0;
            const counter = new Transform({ transform(chunk, encoding, callback) {
              fileBytes += chunk.length; totalBytes += chunk.length;
              if (fileBytes > bounds.maxFileBytes || totalBytes > bounds.maxTotalBytes) return callback(new Error('Archive size limit exceeded during extraction'));
              checksum = crc32(chunk, checksum);
              callback(null, chunk);
            } });
            await pipeline(source, counter, createWriteStream(target, { flags: 'wx', mode: (mode & 0o111) ? 0o755 : 0o644 }));
            if (fileBytes !== entry.uncompressedSize || checksum !== entry.crc32) throw new Error('Archive file checksum or size mismatch');
          }
          zip.readEntry();
        })().catch(reject);
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  return root;
}
