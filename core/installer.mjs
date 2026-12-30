import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import semver from 'semver';
import { extractArchive } from './archive.mjs';
import { FORMATS, platformFormats } from './releases.mjs';
import { removeCachedShortcutIcons, resolveShortcutIcon } from './win-icon.mjs';

const BUNDLE_BINARY_DIRS = {
  win32: ['x86_64-win', 'arm64-win', 'x86-win'],
  darwin: ['MacOS'],
  linux: ['x86_64-linux', 'aarch64-linux', 'i386-linux', 'armv7l-linux'],
};
const STANDALONE_SUFFIX = { win32: '.exe', darwin: '.app' };
const PE_VERSION_KEYS = [
  Buffer.from('ProductVersion\0', 'utf16le'),
  Buffer.from('FileVersion\0', 'utf16le'),
];

export function standardPathOptions({ platform = process.platform, home = homedir(), env = process.env } = {}) {
  if (platform === 'win32') {
    const localBase = env.LOCALAPPDATA || path.win32.join(home, 'AppData/Local');
    return {
      VST3: [
        { label: 'User folder', path: path.win32.join(localBase, 'Programs/Common/VST3') },
        { label: 'Program Files', path: 'C:\\Program Files\\Common Files\\VST3' },
      ],
      Standalone: [
        { label: 'User folder', path: path.win32.join(localBase, 'Programs/OpenVST Standalone') },
        { label: 'Program Files', path: 'C:\\Program Files\\OpenVST Standalone' },
      ],
    };
  }
  if (platform === 'darwin') {
    return {
      VST3: [
        { label: 'User folder (~/Library)', path: path.posix.join(home, 'Library/Audio/Plug-Ins/VST3') },
        { label: 'System folder (/Library)', path: '/Library/Audio/Plug-Ins/VST3' },
      ],
      AU: [
        { label: 'User folder (~/Library)', path: path.posix.join(home, 'Library/Audio/Plug-Ins/Components') },
        { label: 'System folder (/Library)', path: '/Library/Audio/Plug-Ins/Components' },
      ],
      Standalone: [
        { label: 'User folder (~/Applications)', path: path.posix.join(home, 'Applications') },
        { label: 'System folder (/Applications)', path: '/Applications' },
      ],
    };
  }
  return {
    VST3: [
      { label: 'User folder (~/.vst3)', path: path.posix.join(home, '.vst3') },
      { label: 'System folder (/usr/lib/vst3)', path: '/usr/lib/vst3' },
    ],
    Standalone: [
      { label: 'User folder (~/.local/bin)', path: path.posix.join(home, '.local/bin') },
      { label: 'System folder (/usr/local/bin)', path: '/usr/local/bin' },
    ],
  };
}

export function defaultPaths({ platform = process.platform, home = homedir(), env = process.env } = {}) {
  if (platform === 'darwin') {
    return {
      VST3: path.posix.join(home, 'Library/Audio/Plug-Ins/VST3'),
      AU: path.posix.join(home, 'Library/Audio/Plug-Ins/Components'),
      Standalone: path.posix.join(home, 'Applications'),
    };
  }
  if (platform === 'win32') {
    const localBase = env.LOCALAPPDATA || path.win32.join(home, 'AppData/Local');
    return {
      VST3: path.win32.join(localBase, 'Programs/Common/VST3'),
      Standalone: path.win32.join(localBase, 'Programs/OpenVST Standalone'),
    };
  }
  return {
    VST3: path.posix.join(home, '.vst3'),
    Standalone: path.posix.join(home, '.local/bin'),
  };
}

async function exists(filename) {
  try { return await fs.lstat(filename, { bigint: true }); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export async function bundleSizeBytes(targetPath) {
  if (typeof targetPath !== 'string' || !targetPath) return 0;
  const info = await exists(targetPath).catch(() => null);
  if (!info || info.isSymbolicLink()) return 0;
  if (info.isFile()) return Number(info.size);
  if (!info.isDirectory()) return 0;
  const entries = await fs.readdir(targetPath, { withFileTypes: true }).catch(() => []);
  const sizes = await Promise.all(entries.map((entry) => {
    if (entry.isSymbolicLink()) return 0;
    return bundleSizeBytes(path.join(targetPath, entry.name));
  }));
  return sizes.reduce((sum, value) => sum + value, 0);
}

function sameIdentity(info, identity) {
  return info && !info.isSymbolicLink() && String(info.dev) === String(identity.dev) && String(info.ino) === String(identity.ino);
}

function sameFsPath(a, b, platform = process.platform) {
  if (!a || !b) return false;
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function validIdentityPart(value) {
  return (Number.isSafeInteger(value) && value >= 0)
    || (typeof value === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(value) && BigInt(value) <= 0xffffffffffffffffn);
}

// NTFS file IDs can exceed Number precision; JSON stores their exact decimal representation.
function identity(info) { return { dev: String(info.dev), ino: String(info.ino) }; }

function bundleNames(plugin, format, platform = process.platform) {
  const value = plugin.bundleNames?.[format];
  const rawList = Array.isArray(value) ? value : [value];
  const names = value == null ? [] : rawList;
  if (format === 'Standalone') {
    const suffix = STANDALONE_SUFFIX[platform] ?? '';
    return names.map((raw) => {
      if (typeof raw !== 'string' || raw.includes('/') || raw.includes('\\') || raw.includes(':') || raw.includes('..') || /[\x00-\x1f]/.test(raw)) {
        throw new Error('Invalid catalog bundle name for Standalone');
      }
      const stem = raw.replace(/\.(?:exe|app)$/i, '');
      if (!stem || /\.(?:vst3|component|lv2|clap)$/i.test(stem)) {
        throw new Error('Invalid catalog bundle name for Standalone');
      }
      return `${stem}${suffix}`;
    });
  }
  const extension = format === 'VST3' ? '.vst3' : '.component';
  if (names.some((name) => typeof name !== 'string' || name.includes('/') || name.includes('\\') || name.includes(':') || !name.endsWith(extension) || name === extension || /[\x00-\x1f]/.test(name))) throw new Error(`Invalid catalog bundle name for ${format}`);
  return names;
}

function normalizeBundleVersion(raw) {
  if (typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;
  const fourPart = trimmed.match(/^v?(\d+\.\d+\.\d+)\.0$/);
  if (fourPart) trimmed = fourPart[1];
  const normalized = trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
  return semver.valid(normalized) ? normalized : null;
}

async function detectBundleVersion(bundlePath, format) {
  try {
    if (format === 'Standalone' && /\.exe$/i.test(bundlePath)) {
      const handle = await fs.open(bundlePath, 'r');
      try {
        const info = await handle.stat();
        if (info.isFile() && info.size > 0 && info.size <= 128 * 1024 * 1024) {
          const windowBytes = Math.min(info.size, 2 * 1024 * 1024);
          const buffer = Buffer.alloc(windowBytes);
          await handle.read(buffer, 0, windowBytes, info.size - windowBytes);
          const extracted = PE_VERSION_KEYS.reduce((found, key) => {
            if (found) return found;
            const idx = buffer.indexOf(key);
            if (idx < 0) return null;
            const afterKey = idx + key.length;
            const valueStart = [0, 2, 4, 6].map((off) => afterKey + off)
              .find((pos) => pos + 1 < buffer.length && buffer.readUInt16LE(pos) !== 0);
            if (valueStart === undefined) return null;
            const maxChars = Math.min(64, Math.floor((buffer.length - valueStart) / 2));
            const charCount = Array.from({ length: maxChars }, (_, i) => i)
              .find((i) => buffer.readUInt16LE(valueStart + i * 2) === 0);
            if (!charCount) return null;
            return normalizeBundleVersion(buffer.subarray(valueStart, valueStart + charCount * 2).toString('utf16le'));
          }, null);
          if (extracted) return extracted;
        }
      } finally {
        await handle.close();
      }
      return null;
    }
    if (format === 'VST3') {
      const moduleInfoPath = path.join(bundlePath, 'Contents', 'Resources', 'moduleinfo.json');
      const text = await fs.readFile(moduleInfoPath, 'utf8').catch(() => null);
      if (text) {
        try {
          const parsed = JSON.parse(text);
          const version = normalizeBundleVersion(parsed?.Version ?? parsed?.version);
          if (version) return version;
        } catch {
          const match = text.match(/"Version"\s*:\s*"([^"]+)"/i);
          const version = normalizeBundleVersion(match?.[1]);
          if (version) return version;
        }
      }
    }
    const plistPath = path.join(bundlePath, 'Contents', 'Info.plist');
    const plistText = await fs.readFile(plistPath, 'utf8').catch(() => null);
    if (plistText) {
      const match = plistText.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/i)
        || plistText.match(/<key>CFBundleVersion<\/key>\s*<string>([^<]+)<\/string>/i);
      const version = normalizeBundleVersion(match?.[1]);
      if (version) return version;
    }
  } catch { /* Version introspection is best-effort */ }
  return null;
}

function validatePlugin(plugin, platform = process.platform) {
  if (!plugin || typeof plugin.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,100}$/i.test(plugin.id)) throw new Error('Invalid plugin identity');
  if (plugin.aliases != null) {
    if (!Array.isArray(plugin.aliases) || plugin.aliases.some((a) => typeof a !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,100}$/i.test(a))) throw new Error('Invalid plugin aliases');
  }
  FORMATS.forEach((format) => bundleNames(plugin, format, platform));
}

function validateRecord(record, plugin, format, platform = process.platform) {
  const validId = record && (record.pluginId === plugin.id || (Array.isArray(plugin.aliases) && plugin.aliases.includes(record.pluginId)));
  if (!record || !validId || record.format !== format || !bundleNames(plugin, format, platform).includes(record.bundleName)
    || typeof record.path !== 'string' || typeof record.root !== 'string' || !path.isAbsolute(record.path) || !path.isAbsolute(record.root)
    || path.normalize(record.path) !== record.path || path.normalize(record.root) !== record.root
    || record.path !== path.join(record.root, record.bundleName) || typeof record.version !== 'string'
    || !validIdentityPart(record.identity?.dev) || !validIdentityPart(record.identity?.ino)) {
    throw new Error(`Invalid installation receipt for ${plugin.id} ${format}; no files were removed`);
  }
}

async function ownsRecord(record) {
  const info = await exists(record.path);
  if (!info) return false;
  return sameIdentity(info, record.identity) && (info.isDirectory() || info.isFile())
    && await fs.realpath(record.root) === record.root;
}

async function verifyDigest(filename, digest) {
  if (!digest || typeof digest !== 'string' || !/^sha256:[a-f0-9]{64}$/i.test(digest)) {
    throw new Error('Archive is missing a valid sha256 checksum; refusing unverified installation');
  }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filename)) hash.update(chunk);
  if (hash.digest('hex') !== digest.slice(7).toLowerCase()) throw new Error('Archive checksum mismatch; download the release again');
}

async function findBundles(root, names, format, platform) {
  const found = [];
  async function visit(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    await Promise.all(entries.map(async (entry) => {
      const filename = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Unexpected symlink in extracted archive');
      const isDir = entry.isDirectory();
      const isFile = entry.isFile();
      const matchesKind = (format === 'AU' && isDir)
        || (format === 'Standalone' && ((platform === 'darwin' && isDir) || (platform !== 'darwin' && isFile)))
        || (format === 'VST3' && (isDir || isFile));
      if (names.includes(entry.name) && matchesKind) {
        found.push(filename);
        return;
      }
      if (isDir && !/\.(vst3|component|app|lv2|clap)$/i.test(entry.name)) await visit(filename);
    }));
  }
  await visit(root);
  return found;
}

export class Installer {
  #pending = Promise.resolve();
  #recovering = null;
  #plugins = new Map();
  constructor({ dataDir, paths = {}, backupFolder = null, platform = process.platform, home = homedir(), plugins = [] }) {
    if (!dataDir || !path.isAbsolute(dataDir)) throw new Error('Installer data directory must be absolute');
    this.dataDir = path.resolve(dataDir);
    this.platform = platform;
    this.paths = defaultPaths({ platform, home });
    this.setPaths(paths);
    this.setBackupFolder(backupFolder);
    plugins.forEach((plugin) => {
      validatePlugin(plugin, this.platform);
      this.#plugins.set(plugin.id, plugin);
      (plugin.aliases ?? []).forEach((alias) => this.#plugins.set(alias, plugin));
    });
  }

  setBackupFolder(backupFolder) {
    if (typeof backupFolder === 'string' && backupFolder.trim()) {
      this.backupFolder = path.resolve(backupFolder.trim());
      return;
    }
    this.backupFolder = path.join(this.dataDir, 'backups');
  }

  setPaths(paths) {
    if (!paths || typeof paths !== 'object' || Array.isArray(paths)) throw new Error('Invalid plugin paths');
    const updated = { ...this.paths };
    Object.keys(paths).forEach((format) => {
      const directory = paths[format];
      if (!FORMATS.includes(format) || typeof directory !== 'string' || !directory.trim() || !path.isAbsolute(directory.trim()) || directory.includes('\0')) throw new Error(`Invalid installation path for ${format}`);
      updated[format] = path.resolve(directory.trim());
    });
    this.paths = updated;
  }

  #formats(plugin, formats) {
    validatePlugin(plugin, this.platform);
    if (!Array.isArray(formats) || !formats.length || new Set(formats).size !== formats.length) throw new Error('Select at least one plugin format');
    const allowed = platformFormats(this.platform);
    formats.forEach((format) => {
      if (!allowed.includes(format) || !bundleNames(plugin, format, this.platform).length) {
        throw new Error(`Unsupported plugin format ${format}${format === 'AU' ? '; AU requires macOS' : ''}`);
      }
    });
    return formats;
  }

  async #loadReceipts() {
    try {
      const raw = await fs.readFile(path.join(this.dataDir, 'receipts.json'), 'utf8');
      const receipts = JSON.parse(raw);
      if (receipts.version !== 1 || !receipts.installs || typeof receipts.installs !== 'object' || Array.isArray(receipts.installs)) throw new Error('Invalid receipt structure');
      return receipts;
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 1, installs: {} };
      throw new Error(`Installation receipts could not be read. Restore receipts.json before changing installed plugins: ${error.message}`, { cause: error });
    }
  }

  async #writeState(name, value) {
    await fs.mkdir(this.dataDir, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.dataDir, `.${name}-${randomUUID()}.tmp`);
    try {
      const file = await fs.open(temporary, 'wx', 0o600);
      try { await file.writeFile(JSON.stringify(value, null, 2)); await file.sync(); } finally { await file.close(); }
      await fs.rename(temporary, path.join(this.dataDir, name));
    } finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
  }

  async #ensureRecovery(plugin) {
    validatePlugin(plugin, this.platform);
    this.#plugins.set(plugin.id, plugin);
    (plugin.aliases ?? []).forEach((alias) => this.#plugins.set(alias, plugin));
    if (!this.#recovering) {
      this.#recovering = (async () => {
        let journal;
        try {
          const filename = path.join(this.dataDir, 'transaction.json');
          const info = await fs.lstat(filename);
          if (!info.isFile() || info.isSymbolicLink() || info.size > 256 * 1024) throw new Error('Invalid transaction journal file');
          journal = JSON.parse(await fs.readFile(filename, 'utf8'));
        } catch (error) { if (error.code === 'ENOENT') return; throw new Error(`Installation recovery journal could not be read: ${error.message}`, { cause: error }); }
        await this.#recoverJournal(journal);
      })().finally(() => { this.#recovering = null; });
    }
    return this.#recovering;
  }

  async #validateJournal(journal) {
    if (!journal || journal.version !== 1 || !/^[a-f0-9-]{36}$/.test(journal.id)
      || !Array.isArray(journal.changes) || !journal.changes.length || journal.changes.length > FORMATS.length
      || !Array.isArray(journal.directories) || journal.directories.length > FORMATS.length * 2) throw new Error('Invalid installation recovery journal');
    const roots = new Set(), keys = new Set();
    for (const change of journal.changes) {
      const record = change.next || change.previous;
      const plugin = this.#plugins.get(record?.pluginId);
      if (!plugin) throw new Error('Interrupted installation is not in the trusted plugin catalog; recovery was stopped');
      if (!FORMATS.includes(record.format) || keys.has(change.key) || change.key !== `${plugin.id}:${record.format}`) throw new Error('Invalid journal plugin identity');
      keys.add(change.key);
      for (const item of [change.next, change.previous].filter(Boolean)) {
        validateRecord(item, plugin, record.format, this.platform);
        const realRoot = await fs.realpath(item.root).catch((error) => {
          if (error.code === 'ENOENT' && item === change.previous && !change.backup) return null;
          throw error;
        });
        if (realRoot !== null && realRoot !== item.root) throw new Error('Installation recovery path changed or contains a symlink');
        if (realRoot) roots.add(item.root);
      }
    }
    const directories = new Map();
    for (const directory of journal.directories) {
      if (!directory || typeof directory.path !== 'string' || !roots.has(directory.root)
        || path.dirname(directory.path) !== directory.root || !/^\.openvstmanager-(?:backup-)?[a-z0-9]{6}$/i.test(path.basename(directory.path))
        || !validIdentityPart(directory.identity?.dev) || !validIdentityPart(directory.identity?.ino)
        || directories.has(directory.path)) throw new Error('Invalid journal staging directory');
      const info = await exists(directory.path);
      if (info && (!info.isDirectory() || !sameIdentity(info, directory.identity))) throw new Error('Installation recovery staging directory changed');
      directories.set(directory.path, directory);
    }
    const referenced = new Set();
    for (const change of journal.changes) {
      for (const [field, record] of [['prepared', change.next], ['backup', change.previous]]) {
        const filename = change[field];
        if (filename == null) { if (field === 'prepared' && record) throw new Error('Missing journal preparation path'); continue; }
        const directory = typeof filename === 'string' && directories.get(path.dirname(filename));
        if (!record || !directory || referenced.has(directory.path) || directory.root !== record.root || path.basename(filename) !== record.bundleName) throw new Error('Invalid journal bundle path');
        referenced.add(directory.path);
        const contents = await fs.readdir(directory.path).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
        if (contents.some((name) => name !== record.bundleName)) throw new Error('Installation recovery directory contains unrelated files');
        const info = await exists(filename);
        if (info && !sameIdentity(info, record.identity)) throw new Error('Installation recovery bundle ownership changed');
      }
    }
    if (referenced.size !== directories.size) throw new Error('Journal contains unrelated directories');
  }

  async #recoverJournal(journal) {
    await this.#validateJournal(journal);
    const receipts = await this.#loadReceipts();
    const committed = receipts.transactionId === journal.id;
    if (!committed) {
      // Validate the entire rollback before removing anything; repeat safely after another interruption.
      for (const change of journal.changes) {
        if (change.next) {
          const current = await exists(change.next.path);
          if (current && !sameIdentity(current, change.next.identity)
            && !(change.previous?.path === change.next.path && sameIdentity(current, change.previous.identity))) throw new Error('Recovery stopped: an external plugin occupies the installation path');
        }
        if (change.backup) {
          const backup = await exists(change.backup), previous = await exists(change.previous.path);
          const originalPresent = sameIdentity(previous, change.previous.identity);
          const replacementPresent = change.next?.path === change.previous.path && sameIdentity(previous, change.next.identity);
          if ((!backup && !originalPresent) || (backup && originalPresent) || (previous && !originalPresent && !replacementPresent)) throw new Error('Recovery stopped: the previous installation or its backup changed');
        }
      }
      for (const change of [...journal.changes].reverse()) {
        if (change.next && sameIdentity(await exists(change.next.path), change.next.identity)) await fs.rm(change.next.path, { recursive: true });
        if (change.backup && await exists(change.backup)) {
          if (await exists(change.previous.path)) throw new Error('Recovery stopped: restore destination is occupied');
          await fs.rename(change.backup, change.previous.path);
        }
      }
    }
    // A receipt commit is final. Obsolete backup cleanup must never roll back a newer version.
    await Promise.allSettled(journal.directories.map((directory) => fs.rm(directory.path, { recursive: true, force: true })));
    await fs.rm(path.join(this.dataDir, 'transaction.json'), { force: true });
    return committed;
  }

  #findRecord(receipts, plugin, format) {
    const canonicalKey = `${plugin.id}:${format}`;
    if (receipts.installs[canonicalKey]) return { key: canonicalKey, record: receipts.installs[canonicalKey] };
    const aliases = plugin.aliases || [];
    const matchedAlias = aliases.find((alias) => Boolean(receipts.installs[`${alias}:${format}`]));
    if (matchedAlias) {
      const aliasKey = `${matchedAlias}:${format}`;
      return { key: aliasKey, record: receipts.installs[aliasKey] };
    }
    const allowedNames = bundleNames(plugin, format, this.platform);
    const matchedKey = Object.keys(receipts.installs).find((key) => {
      const candidate = receipts.installs[key];
      if (candidate.format !== format || !allowedNames.includes(candidate.bundleName)) return false;
      return candidate.pluginId === plugin.id || Boolean(plugin.aliases?.includes(candidate.pluginId));
    });
    return matchedKey ? { key: matchedKey, record: receipts.installs[matchedKey] } : null;
  }

  async #detect(plugin) {
    validatePlugin(plugin, this.platform);
    const receipts = await this.#loadReceipts().catch(() => ({ installs: {} }));
    let receiptsModified = false;
    const installed = [];
    const seen = new Set();
    const supportedFormats = platformFormats(this.platform);
    await supportedFormats.reduce(async (prevFormat, format) => {
      await prevFormat;
      const canonicalKey = `${plugin.id}:${format}`;
      const found = this.#findRecord(receipts, plugin, format);
      const record = found?.record;
      if (record) {
        try {
          validateRecord(record, plugin, format, this.platform);
          if (await exists(record.path)) {
            const managed = await ownsRecord(record);
            if (managed && found.key !== canonicalKey) {
              receipts.installs[canonicalKey] = { ...record, pluginId: plugin.id };
              delete receipts.installs[found.key];
              receiptsModified = true;
            }
            const configuredRoot = this.paths[format]
              ? await fs.realpath(this.paths[format]).catch(() => path.resolve(this.paths[format]))
              : null;
            const locationMismatch = Boolean(managed && configuredRoot && !sameFsPath(path.resolve(record.root), configuredRoot, this.platform));
            installed.push({ format, version: managed ? record.version : null, path: record.path, managed, ...(locationMismatch ? { locationMismatch: true } : {}) });
            seen.add(record.path);
          }
        } catch { /* Invalid records never grant ownership. */ }
      }
      if (this.paths[format]) {
        const root = await fs.realpath(this.paths[format]).catch((error) => { if (error.code === 'ENOENT') return null; throw error; });
        if (root) {
          const allowedBundleNames = bundleNames(plugin, format, this.platform);
          await allowedBundleNames.reduce(async (prevName, name) => {
            await prevName;
            const filename = path.join(root, name);
            if (!seen.has(filename) && await exists(filename)) {
              const detectedVersion = await detectBundleVersion(filename, format);
              installed.push({ format, version: detectedVersion, path: filename, managed: false });
              seen.add(filename);
            }
          }, Promise.resolve());
        }
      }
    }, Promise.resolve());
    // Also scan 1 subfolder deep for manually extracted archives (e.g., VST3/<ReleaseFolder>/Plugin.vst3).
    const missingFormats = supportedFormats.filter((format) => this.paths[format] && !installed.some((item) => item.format === format));
    const formatSubDirs = (await Promise.all(missingFormats.map(async (format) => {
      const root = await fs.realpath(this.paths[format]).catch(() => null);
      if (!root) return [];
      const rootEntries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
      return rootEntries
        .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && !entry.name.startsWith('.openvstmanager-') && !/\.(?:vst3|component|app|lv2|clap)$/i.test(entry.name))
        .map((entry) => ({ format, subRoot: path.join(root, entry.name) }));
    }))).flat();
    await formatSubDirs.reduce(async (previous, { format, subRoot }) => {
      await previous;
      if (installed.some((item) => item.format === format)) return;
      const allowedBundleNames = bundleNames(plugin, format, this.platform);
      const matchedName = await allowedBundleNames.reduce(async (foundPromise, name) => {
        const found = await foundPromise;
        if (found) return found;
        const candidate = path.join(subRoot, name);
        if (seen.has(candidate)) return null;
        const info = await exists(candidate);
        if (!info || info.isSymbolicLink()) return null;
        return candidate;
      }, Promise.resolve(null));
      if (matchedName) {
        const detectedVersion = await detectBundleVersion(matchedName, format);
        installed.push({ format, version: detectedVersion, path: matchedName, managed: false });
        seen.add(matchedName);
      }
    }, Promise.resolve());
    if (receiptsModified) {
      await this.#writeState('receipts.json', receipts).catch(() => {});
    }
    return installed;
  }

  async detect(plugin) { await this.#pending; await this.#ensureRecovery(plugin); return this.#detect(plugin); }

  #serialize(operation) {
    const result = this.#pending.then(operation);
    this.#pending = result.catch(() => {});
    return result;
  }

  install({ plugin, tag, archivePath = null, sourceDir = null, formats, digest, overwrite = false, skipDigest = false }) {
    return this.#serialize(async () => {
      this.#formats(plugin, formats);
      await this.#ensureRecovery(plugin);
      if (typeof tag !== 'string' || !tag.trim() || tag.length > 200) throw new Error('Invalid plugin version');
      const receipts = await this.#loadReceipts();
      if (!sourceDir && !skipDigest) await verifyDigest(archivePath, digest);
      await fs.mkdir(this.dataDir, { recursive: true, mode: 0o700 });
      const tempStage = !sourceDir && await fs.mkdtemp(path.join(this.dataDir, '.extract-'));
      const stage = sourceDir || tempStage;
      try {
        if (tempStage) await extractArchive(archivePath, tempStage);
        const changes = [];
        const extraCleanups = [];
        for (const format of formats) {
          const candidates = await findBundles(stage, bundleNames(plugin, format, this.platform), format, this.platform);
          if (candidates.length !== 1) throw new Error(candidates.length ? `Multiple matching ${format} bundles in the archive` : `Archive is missing the expected ${format} bundle`);
          const source = candidates[0], bundleName = path.basename(source);
          const sourceInfo = await fs.lstat(source);
          if (sourceInfo.isFile() && sourceInfo.size === 0) {
            throw new Error(`Archive contains an empty ${format} bundle (${bundleName})`);
          }
          if (sourceInfo.isFile() && this.platform !== 'win32') {
            await fs.chmod(source, 0o755);
          }
          if (sourceInfo.isDirectory()) {
            const binaryDirs = BUNDLE_BINARY_DIRS[this.platform] ?? BUNDLE_BINARY_DIRS.linux;
            const hasBinary = (await Promise.all(binaryDirs.map(async (archDir) => {
              const dirPath = path.join(source, 'Contents', archDir);
              const names = await fs.readdir(dirPath).catch(() => []);
              const stats = await Promise.all(names.map(async (name) => {
                const binaryPath = path.join(dirPath, name);
                const entry = await fs.lstat(binaryPath).catch(() => null);
                if (entry?.isFile() && entry.size > 0 && this.platform !== 'win32') {
                  await fs.chmod(binaryPath, 0o755).catch(() => {});
                }
                return entry;
              }));
              return stats.some((entry) => entry && entry.isFile() && entry.size > 0);
            }))).some(Boolean);
            if (!hasBinary) {
              throw new Error(`Archive contains an incomplete ${format} bundle (${bundleName}): missing plugin binary under Contents/`);
            }
          }
          await fs.mkdir(this.paths[format], { recursive: true });
          const root = await fs.realpath(this.paths[format]);
          const target = path.join(root, bundleName), key = `${plugin.id}:${format}`;
          const found = this.#findRecord(receipts, plugin, format);
          const previous = found?.record;
          const oldAliasKey = found && found.key !== key ? found.key : null;
          let previousOwned = false;
          if (previous) {
            validateRecord(previous, plugin, format, this.platform);
            if (await exists(previous.path)) {
              previousOwned = await ownsRecord(previous);
              if (!previousOwned && !overwrite) throw new Error(`Installation ownership changed externally: ${previous.path}`);
            }
          }
          let changePrevious = previousOwned ? previous : null;
          const targetInfo = await exists(target);
          if (targetInfo) {
            const isOwnedPrevious = previousOwned && sameFsPath(previous.path, target, this.platform);
            if (!isOwnedPrevious) {
              if (!overwrite) throw new Error(`An unmanaged plugin already exists at ${target}. Move it before installing with OpenVST Manager.`);
              changePrevious = {
                pluginId: plugin.id,
                format,
                bundleName,
                path: target,
                root,
                version: 'existing',
                identity: identity(targetInfo),
              };
              if (previousOwned && !sameFsPath(previous.path, target, this.platform) && await exists(previous.path)) {
                extraCleanups.push(previous.path);
              }
            }
          }
          changes.push({ key, oldAliasKey, format, source, target, root, bundleName, previous: changePrevious });
        }
        await this.#transaction(receipts, changes, tag);
        for (const oldPath of extraCleanups) {
          await fs.rm(oldPath, { recursive: true, force: true }).catch(() => {});
        }
      } finally { if (tempStage) await fs.rm(tempStage, { recursive: true, force: true }).catch(() => {}); }
      return this.#detect(plugin);
    });
  }

  move({ plugin, formats, overwrite = false }) {
    return this.#serialize(async () => {
      this.#formats(plugin, formats);
      await this.#ensureRecovery(plugin);
      const receipts = await this.#loadReceipts();
      const changes = [];
      const extraCleanups = [];
      for (const format of formats) {
        const key = `${plugin.id}:${format}`;
        const found = this.#findRecord(receipts, plugin, format);
        const previous = found?.record;
        const oldAliasKey = found && found.key !== key ? found.key : null;
        await fs.mkdir(this.paths[format], { recursive: true });
        const root = await fs.realpath(this.paths[format]);
        const bundleName = previous?.bundleName || bundleNames(plugin, format, this.platform)[0];
        const target = path.join(root, bundleName);

        if (previous && sameFsPath(previous.path, target, this.platform) && await exists(target)) {
          continue;
        }

        if (previous && await exists(previous.path) && await ownsRecord(previous)) {
          let changePrevious = previous;
          const targetInfo = await exists(target);
          if (targetInfo) {
            if (!overwrite) throw new Error(`An unmanaged plugin already exists at ${target}. Move it before moving with OpenVST Manager.`);
            changePrevious = {
              pluginId: plugin.id,
              format,
              bundleName,
              path: target,
              root,
              version: 'existing',
              identity: identity(targetInfo),
            };
            extraCleanups.push(previous.path);
          }
          changes.push({
            key,
            oldAliasKey,
            format,
            source: previous.path,
            target,
            root,
            bundleName,
            previous: changePrevious,
            version: previous.version,
          });
        } else {
          const targetInfo = await exists(target);
          if (targetInfo && previous) {
            receipts.installs[key] = {
              pluginId: plugin.id,
              format,
              bundleName,
              path: target,
              root,
              version: previous.version,
              identity: identity(targetInfo),
            };
            if (oldAliasKey) delete receipts.installs[oldAliasKey];
          } else {
            throw new Error(`Cannot move ${plugin.id} ${format}: installation not found at ${previous?.path || 'source'}`);
          }
        }
      }
      if (changes.length) {
        await this.#transaction(receipts, changes, changes[0]?.version || 'moved');
        for (const oldPath of extraCleanups) {
          await fs.rm(oldPath, { recursive: true, force: true }).catch(() => {});
        }
      } else {
        await this.#writeState('receipts.json', receipts);
      }
      return this.#detect(plugin);
    });
  }

  uninstall({ plugin, formats, unmanaged = false }) {
    return this.#serialize(async () => {
      this.#formats(plugin, formats);
      await this.#ensureRecovery(plugin);
      const receipts = await this.#loadReceipts(), changes = [];
      const extraCleanups = [];
      for (const format of formats) {
        const key = `${plugin.id}:${format}`;
        const found = this.#findRecord(receipts, plugin, format);
        const previous = found?.record;
        const oldAliasKey = found && found.key !== key ? found.key : null;
        let changePrevious = null;
        if (previous) {
          validateRecord(previous, plugin, format, this.platform);
          if (await exists(previous.path) && !await ownsRecord(previous)) throw new Error(`Installation ownership or path changed externally: ${previous.path}`);
          changePrevious = previous;
        }
        if (unmanaged && this.paths[format]) {
          const root = await fs.realpath(this.paths[format]).catch(() => null);
          if (root) {
            await bundleNames(plugin, format, this.platform).reduce(async (prevName, name) => {
              await prevName;
              const filename = path.join(root, name);
              const info = await exists(filename);
              if (info && (!changePrevious || changePrevious.path !== filename)) {
                if (!changePrevious) {
                  changePrevious = {
                    pluginId: plugin.id,
                    format,
                    bundleName: name,
                    path: filename,
                    root,
                    version: 'unmanaged',
                    identity: identity(info),
                  };
                  return;
                }
                extraCleanups.push(filename);
              }
            }, Promise.resolve());
          }
        }
        if (changePrevious) {
          changes.push({ key, oldAliasKey, previous: changePrevious });
        }
      }
      if (changes.length) await this.#transaction(receipts, changes);
      for (const extra of extraCleanups) {
        await fs.rm(extra, { recursive: true, force: true }).catch(() => {});
      }
      return this.#detect(plugin);
    });
  }

  async #transaction(receipts, changes, version) {
    const journal = { version: 1, id: randomUUID(), directories: [], changes: [] };
    let journalWritten = false;
    const directory = async (root, prefix) => {
      const filename = await fs.mkdtemp(path.join(root, prefix));
      journal.directories.push({ path: filename, root, identity: identity(await fs.lstat(filename, { bigint: true })) });
      return filename;
    };
    try {
      const next = { version: 1, transactionId: journal.id, installs: { ...receipts.installs } };
      for (const change of changes) {
        const entry = { key: change.key, previous: change.previous || null, next: null, prepared: null, backup: null };
        if (change.source) {
          entry.prepared = path.join(await directory(change.root, '.openvstmanager-'), change.bundleName);
          await fs.cp(change.source, entry.prepared, { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true });
          entry.next = { pluginId: change.key.slice(0, change.key.lastIndexOf(':')), format: change.format, bundleName: change.bundleName, path: change.target, root: change.root, version: change.version || version, identity: identity(await fs.lstat(entry.prepared, { bigint: true })) };
          next.installs[change.key] = entry.next;
          if (change.oldAliasKey) delete next.installs[change.oldAliasKey];
        } else {
          delete next.installs[change.key];
          if (change.oldAliasKey) delete next.installs[change.oldAliasKey];
        }
        if (change.previous && await exists(change.previous.path)) {
          if (!await ownsRecord(change.previous)) throw new Error(`Installation ownership changed: ${change.previous.path}`);
          entry.backup = path.join(await directory(change.previous.root, '.openvstmanager-backup-'), change.previous.bundleName);
        }
        journal.changes.push(entry);
      }
      // No installed files move until the complete recovery plan is durably written.
      await this.#validateJournal(journal);
      await this.#writeState('transaction.json', journal);
      journalWritten = true;
      const installedAt = new Date();
      for (const change of journal.changes) {
        if (change.backup) {
          if (!await ownsRecord(change.previous)) throw new Error('Installation ownership changed before replacement');
          await fs.rename(change.previous.path, change.backup);
        }
        if (change.prepared) {
          if (await exists(change.next.path)) throw new Error(`An unmanaged plugin appeared at ${change.next.path}`);
          await fs.rename(change.prepared, change.next.path);
          // Refresh mtime so DAWs that cache plugin timestamps reliably rescan newly unpacked builds.
          await fs.utimes(change.next.path, installedAt, installedAt).catch(() => {});
        }
      }
      await this.#writeState('receipts.json', next);
      if (this.backupFolder) {
        for (const change of journal.changes) {
          if (change.backup && await exists(change.backup)) {
            try {
              const safeVer = String(change.previous.version || 'backup').replace(/[^a-zA-Z0-9._-]/g, '_');
              const archiveDir = path.join(this.backupFolder, `${change.previous.pluginId}-${safeVer}`);
              await fs.mkdir(archiveDir, { recursive: true });
              await fs.cp(change.backup, path.join(archiveDir, change.previous.bundleName), { recursive: true, force: true, verbatimSymlinks: true });
            } catch { /* Backups to external folder are best-effort */ }
          }
        }
      }
      await this.#recoverJournal(journal);
    } catch (error) {
      if (journalWritten) {
        try {
          if (await this.#recoverJournal(journal)) return;
        } catch (failure) {
          throw new AggregateError([error, failure], `Installation interrupted; automatic recovery could not finish. Preserve ${path.join(this.dataDir, 'transaction.json')} and the .openvstmanager backup folders. ${failure.message}`);
        }
      } else {
        await Promise.allSettled(journal.directories.map((item) => fs.rm(item.path, { recursive: true, force: true })));
      }
      throw error;
    }
  }
}

export async function inspectDirectoryFormats(directory, plugin, platform = process.platform) {
  validatePlugin(plugin, platform);
  const supported = platformFormats(platform).filter((format) => Boolean(plugin.bundleNames[format]));
  const detections = await Promise.all(supported.map(async (format) => {
    const candidates = await findBundles(directory, bundleNames(plugin, format, platform), format, platform);
    if (candidates.length !== 1) return null;
    const version = await detectBundleVersion(candidates[0], format);
    return { format, version };
  }));
  const valid = detections.filter(Boolean);
  const firstVersion = valid.find((item) => Boolean(item.version))?.version ?? null;
  return { formats: valid.map((item) => item.format), version: firstVersion };
}

export async function inspectArchiveFormats(archivePath, plugin, platform = process.platform) {
  validatePlugin(plugin, platform);
  const stage = await fs.mkdtemp(path.join(tmpdir(), 'openvst-inspect-'));
  try {
    await extractArchive(archivePath, stage);
    return await inspectDirectoryFormats(stage, plugin, platform);
  } finally {
    await fs.rm(stage, { recursive: true, force: true }).catch(() => {});
  }
}

const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const INVALID_WIN_FILENAME = /[\\/:*?"<>|\x00-\x1f]/;

export function createDesktopShortcuts({ desktopDir, writeShortcut, readShortcut, iconCacheDir = null, buildShortcutIcon = null, linuxIconPath = null, platform = 'win32' }) {
  if (platform !== 'win32' && platform !== 'linux') return null;
  if (typeof desktopDir !== 'string' || !desktopDir.trim() || !path.isAbsolute(desktopDir)) {
    throw new Error('Desktop directory must be an absolute path');
  }
  if (iconCacheDir !== null && (typeof iconCacheDir !== 'string' || !iconCacheDir.trim() || !path.isAbsolute(iconCacheDir))) {
    throw new Error('Shortcut icon cache directory must be an absolute path');
  }
  const resolvedDesktop = path.resolve(desktopDir.trim());
  const resolvedIconDir = iconCacheDir && path.resolve(iconCacheDir.trim());

  if (platform === 'linux') {
    const rawLinuxIcon = typeof linuxIconPath === 'string' ? linuxIconPath : '';
    const linuxIconArg = rawLinuxIcon.trim();
    const resolvedLinuxIcon = (linuxIconArg && path.resolve(linuxIconArg)) || 'audio-x-generic';
    return {
      async ensure({ plugin, targetPath }) {
        if (typeof plugin?.name !== 'string') throw new Error('Invalid plugin name for desktop shortcut');
        const rawName = plugin.name.trim();
        if (!rawName || INVALID_WIN_FILENAME.test(rawName) || rawName.includes('..') || /[. ]$/.test(rawName)) {
          throw new Error('Invalid plugin name for desktop shortcut');
        }
        if (typeof targetPath !== 'string' || !path.isAbsolute(targetPath) || targetPath.includes('\0') || /[\r\n"]/.test(targetPath)) {
          throw new Error('Desktop shortcut target must be an absolute path');
        }
        const resolvedTarget = path.resolve(targetPath);
        const shortcutPath = path.join(resolvedDesktop, `${rawName}.desktop`);
        // Materialize bundled icons out of AppImage/asar mounts into a persistent user directory.
        const defaultIcon = resolvedLinuxIcon.includes('.asar') ? 'audio-x-generic' : resolvedLinuxIcon;
        const cachedIconTarget = resolvedIconDir && linuxIconArg && path.join(resolvedIconDir, 'openvst-manager.png');
        const iconData = cachedIconTarget && await fs.readFile(resolvedLinuxIcon).catch(() => null);
        if (cachedIconTarget && iconData?.length) {
          await fs.mkdir(resolvedIconDir, { recursive: true });
          await fs.writeFile(cachedIconTarget, iconData, { mode: 0o644 });
        }
        const iconValue = cachedIconTarget && iconData?.length ? cachedIconTarget : defaultIcon;
        const desktopEntry = [
          '[Desktop Entry]',
          'Type=Application',
          `Name=${rawName}`,
          `Exec="${resolvedTarget}"`,
          `Icon=${iconValue}`,
          'Terminal=false',
          'Categories=AudioVideo;Audio;',
          `X-OpenVSTManager-Plugin=${plugin.id}`,
          '',
        ].join('\n');
        await fs.mkdir(resolvedDesktop, { recursive: true });
        await fs.writeFile(shortcutPath, desktopEntry, { mode: 0o755 });
        return shortcutPath;
      },
      async upgradeExisting() {
        return false;
      },
      async remove({ plugin, targetPath = null }) {
        if (typeof plugin?.name !== 'string') throw new Error('Invalid plugin name for desktop shortcut');
        const rawName = plugin.name.trim();
        if (!rawName || INVALID_WIN_FILENAME.test(rawName) || rawName.includes('..') || /[. ]$/.test(rawName)) {
          throw new Error('Invalid plugin name for desktop shortcut');
        }
        const shortcutPath = path.join(resolvedDesktop, `${rawName}.desktop`);
        const info = await exists(shortcutPath);
        if (!info || info.isSymbolicLink() || !info.isFile()) return false;
        const text = await fs.readFile(shortcutPath, 'utf8').catch(() => '');
        const execMatch = text.match(/^Exec="?([^"\r\n]+)"?$/m);
        const linkedTarget = execMatch?.[1] && path.resolve(execMatch[1]);
        if (!linkedTarget) return false;
        const expectedNames = bundleNames(plugin, 'Standalone', 'linux').map((name) => name.toLowerCase());
        const matchesTarget = Boolean(targetPath) && sameFsPath(linkedTarget, path.resolve(targetPath), 'linux');
        const matchesBundle = expectedNames.includes(path.basename(linkedTarget).toLowerCase());
        if (!matchesTarget && !matchesBundle) return false;
        await fs.rm(shortcutPath, { force: true });
        return true;
      },
    };
  }

  return {
    async ensure({ plugin, targetPath }) {
      if (typeof plugin?.name !== 'string') throw new Error('Invalid plugin name for desktop shortcut');
      const rawName = plugin.name.trim();
      if (!rawName || INVALID_WIN_FILENAME.test(rawName) || rawName.includes('..') || /[. ]$/.test(rawName) || RESERVED_WIN_NAMES.test(rawName)) {
        throw new Error('Invalid plugin name for desktop shortcut');
      }
      if (typeof targetPath !== 'string' || !path.isAbsolute(targetPath) || !/\.exe$/i.test(targetPath)) {
        throw new Error('Desktop shortcut target must be an absolute .exe path');
      }
      const resolvedTarget = path.resolve(targetPath);
      const shortcutPath = path.join(resolvedDesktop, `${rawName}.lnk`);
      const iconPath = await resolveShortcutIcon({
        pluginId: plugin.id,
        targetPath: resolvedTarget,
        iconCacheDir: resolvedIconDir,
        buildShortcutIcon,
      });
      await fs.mkdir(resolvedDesktop, { recursive: true });
      const created = writeShortcut(shortcutPath, {
        target: resolvedTarget,
        cwd: path.dirname(resolvedTarget),
        icon: iconPath,
        iconIndex: 0,
        description: rawName,
      });
      if (created === false) throw new Error(`Could not write desktop shortcut for ${rawName}`);
      return shortcutPath;
    },
    async upgradeExisting({ plugin, targetPath }) {
      if (!resolvedIconDir || typeof buildShortcutIcon !== 'function') return false;
      if (typeof plugin?.name !== 'string') return false;
      const rawName = plugin.name.trim();
      if (!rawName || INVALID_WIN_FILENAME.test(rawName) || rawName.includes('..') || /[. ]$/.test(rawName) || RESERVED_WIN_NAMES.test(rawName)) {
        return false;
      }
      if (typeof targetPath !== 'string' || !path.isAbsolute(targetPath) || !/\.exe$/i.test(targetPath)) return false;
      const shortcutPath = path.join(resolvedDesktop, `${rawName}.lnk`);
      const info = await exists(shortcutPath);
      if (!info || info.isSymbolicLink() || !info.isFile()) return false;
      const link = readShortcut(shortcutPath);
      if (typeof link?.target !== 'string' || !link.target) return false;
      const resolvedTarget = path.resolve(targetPath);
      if (!sameFsPath(path.resolve(link.target), resolvedTarget, 'win32')) return false;
      const desiredIcon = await resolveShortcutIcon({
        pluginId: plugin.id,
        targetPath: resolvedTarget,
        iconCacheDir: resolvedIconDir,
        buildShortcutIcon,
      });
      const currentIcon = typeof link.icon === 'string' && link.icon && path.resolve(link.icon);
      if (currentIcon && sameFsPath(currentIcon, desiredIcon, 'win32') && await exists(currentIcon)) return false;
      const updated = writeShortcut(shortcutPath, {
        target: resolvedTarget,
        cwd: path.dirname(resolvedTarget),
        icon: desiredIcon,
        iconIndex: 0,
        description: rawName,
      });
      return updated !== false;
    },
    async remove({ plugin, targetPath = null }) {
      if (typeof plugin?.name !== 'string') throw new Error('Invalid plugin name for desktop shortcut');
      const rawName = plugin.name.trim();
      if (!rawName || INVALID_WIN_FILENAME.test(rawName) || rawName.includes('..') || /[. ]$/.test(rawName) || RESERVED_WIN_NAMES.test(rawName)) {
        throw new Error('Invalid plugin name for desktop shortcut');
      }
      const shortcutPath = path.join(resolvedDesktop, `${rawName}.lnk`);
      const info = await exists(shortcutPath);
      if (!info || info.isSymbolicLink() || !info.isFile()) {
        await removeCachedShortcutIcons(plugin?.id, resolvedIconDir);
        return false;
      }
      const link = readShortcut(shortcutPath);
      if (typeof link?.target !== 'string' || !link.target) return false;
      const linkedTarget = path.resolve(link.target);
      const expectedExeNames = bundleNames(plugin, 'Standalone', 'win32').map((name) => name.toLowerCase());
      const matchesTarget = Boolean(targetPath) && sameFsPath(linkedTarget, path.resolve(targetPath), 'win32');
      const matchesBundle = expectedExeNames.includes(path.basename(linkedTarget).toLowerCase());
      if (!matchesTarget && !matchesBundle) return false;
      await fs.rm(shortcutPath, { force: true });
      await removeCachedShortcutIcons(plugin?.id, resolvedIconDir);
      return true;
    },
  };
}
