import semver from 'semver';

export const FORMATS = ['VST3', 'AU', 'Standalone'];
export const ARCHIVE_PATTERN = /\.(?:zip|tar\.gz|tgz)$/i;
const FORMAT_BY_UPPER = {
  VST3: 'VST3',
  AU: 'AU',
  LV2: 'LV2',
  CLAP: 'CLAP',
  STANDALONE: 'Standalone',
};

export function platformFormats(platform = process.platform) {
  if (platform === 'darwin') return ['VST3', 'AU', 'Standalone'];
  return ['VST3', 'Standalone'];
}

export function compatibleAsset(name, platform, arch) {
  if (typeof name !== 'string' || !ARCHIVE_PATTERN.test(name)) return false;
  const mac = /macos|darwin|(?:^|[-_])mac(?:[-_.]|$)/i.test(name);
  const windows = /windows|win64|win32|(?:^|[-_])win(?:[-_.]|$)/i.test(name);
  const linux = /linux/i.test(name);
  if (platform === 'darwin' ? !mac : platform === 'win32' ? !windows : platform === 'linux' ? !linux : true) return false;
  if (/universal/i.test(name)) return platform === 'darwin';
  if (/arm64|aarch64/i.test(name)) return arch === 'arm64';
  if (/x64|x86_64|amd64|win64/i.test(name)) return arch === 'x64';
  // The catalog's unqualified macOS archives are universal; other legacy builds are x64.
  return platform === 'darwin' || arch === 'x64';
}

export function trustedAssetURL(value, repo) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'github.com' && !url.username && !url.password && !url.port
      && url.pathname.startsWith(`/alanmarcero/${repo}/releases/download/`);
  } catch { return false; }
}

export function normalizeReleases(raw, { platform, arch, repo, includePrereleases = false }) {
  if (!Array.isArray(raw)) throw new Error('GitHub returned an invalid release list.');
  return raw.filter(r => !r.draft && (includePrereleases || !r.prerelease) && typeof r.tag_name === 'string')
    .map(r => {
      const rawAssets = Array.isArray(r.assets) ? r.assets : [];
      return {
        tag: r.tag_name, name: r.name || r.tag_name, publishedAt: r.published_at,
        notes: typeof r.body === 'string' ? r.body : '',
        url: `https://github.com/alanmarcero/${repo}/releases/tag/${encodeURIComponent(r.tag_name)}`,
        prerelease: Boolean(r.prerelease),
        assets: rawAssets.filter(a => trustedAssetURL(a.browser_download_url, repo) && ARCHIVE_PATTERN.test(a.name))
          .map(a => ({ name: a.name, url: a.browser_download_url, size: a.size, digest: a.digest || null, compatible: compatibleAsset(a.name, platform, arch) })),
      };
    }).sort((a,b) => {
      const av = semver.valid(a.tag), bv = semver.valid(b.tag);
      return av && bv ? semver.rcompare(av,bv) : (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0);
    });
}

export const assetFormatOf = asset => {
  const token = asset?.name?.match(/(?:^|[-_])(VST3|AU|LV2|CLAP|Standalone)(?:[-_.]|$)/i)?.[1];
  if (!token) return undefined;
  return FORMAT_BY_UPPER[token.toUpperCase()];
};

export function hasCompatibleAssetForFormat(release, format) {
  if (!release || !Array.isArray(release.assets)) return false;
  const assets = release.assets.filter(a => a.compatible);
  return assets.some(a => assetFormatOf(a) === format || !assetFormatOf(a));
}

export function selectAsset(release, format) {
  const assets = release.assets.filter(a => a.compatible);
  const zipAssets = assets.filter(a => /\.zip$/i.test(a.name));
  const asset = zipAssets.find(a => assetFormatOf(a) === format)
    || assets.find(a => assetFormatOf(a) === format)
    || zipAssets.find(a => !assetFormatOf(a))
    || assets.find(a => !assetFormatOf(a));
  if (!asset) throw new Error(`No compatible ${format} download is available for this system.`);
  return asset;
}

export const DEFAULT_SCREENSHOT_PATH = 'docs/screenshots/preview.png';
export const PLUGIN_TYPES = ['drum', 'synth', 'fx'];

export function normalizeScreenshotPath(value) {
  if (value == null) return DEFAULT_SCREENSHOT_PATH;
  if (
    typeof value !== 'string' ||
    !value.length ||
    value.length > 260 ||
    !/^[A-Za-z0-9._/-]+$/.test(value) ||
    value.startsWith('/') ||
    value.includes('..') ||
    !/\.(png|jpe?g|webp)$/i.test(value)
  ) {
    throw new Error('Invalid catalog screenshot path.');
  }
  return value;
}

export function validateCatalog(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) throw new Error('Invalid plugin catalog.');
  const ids = new Set();
  return value.map(p => {
    if (!p || typeof p.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(p.id) || p.id.includes('..')) throw new Error('Invalid catalog id.');
    if (typeof p.repo !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(p.repo) || p.repo.includes('..')) throw new Error('Invalid catalog repository.');
    if (ids.has(p.id)) throw new Error('Invalid catalog: duplicate plugin.');
    ids.add(p.id);
    for (const key of ['name','description','category']) if (typeof p[key] !== 'string' || p[key].length > 1000) throw new Error(`Invalid catalog ${key}.`);
    if (!p.bundleNames?.VST3) throw new Error('Missing VST3 bundle name.');
    const bundleNames = {};
    Object.keys(p.bundleNames).forEach(format => {
      if (!FORMATS.includes(format)) throw new Error('Invalid plugin bundle name.');
      const name = p.bundleNames[format];
      const names = Array.isArray(name) ? name : [name];
      if (!names.length || names.length > 8) throw new Error('Invalid plugin bundle name.');
      const invalidEntry = names.some(value => {
        if (typeof value !== 'string' || !value.trim() || /[\\/:\x00-\x1f]/.test(value) || value.includes('..')) return true;
        if (format === 'VST3') return !value.endsWith('.vst3') || value === '.vst3';
        if (format === 'AU') return !value.endsWith('.component') || value === '.component';
        return /\.(?:vst3|component|lv2|clap)$/i.test(value);
      });
      if (invalidEntry) throw new Error('Invalid plugin bundle name.');
      bundleNames[format] = name;
    });
    let aliases;
    if (p.aliases != null) {
      if (!Array.isArray(p.aliases) || p.aliases.length > 10 || p.aliases.some(a => typeof a !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(a) || a.includes('..'))) {
        throw new Error('Invalid catalog aliases.');
      }
      aliases = [...p.aliases];
    }
    if (p.bundledFallback !== undefined && typeof p.bundledFallback !== 'boolean') {
      throw new Error('Invalid catalog bundledFallback.');
    }
    const normalizedType = p.type === 'tool' ? 'fx' : p.type;
    if (normalizedType !== undefined && !PLUGIN_TYPES.includes(normalizedType)) {
      throw new Error('Invalid catalog plugin type.');
    }
    if (p.cpuGrade !== undefined && (!Number.isInteger(p.cpuGrade) || p.cpuGrade < 1 || p.cpuGrade > 10)) {
      throw new Error('Invalid catalog cpuGrade.');
    }
    if (p.cpuPercent !== undefined && (typeof p.cpuPercent !== 'number' || !Number.isFinite(p.cpuPercent) || p.cpuPercent < 0 || p.cpuPercent > 1000)) {
      throw new Error('Invalid catalog cpuPercent.');
    }
    if (p.installSize !== undefined && (!Number.isInteger(p.installSize) || p.installSize <= 0)) {
      throw new Error('Invalid catalog installSize.');
    }
    const screenshotPath = normalizeScreenshotPath(p.screenshotPath);
    return { id:p.id,repo:p.repo,name:p.name,description:p.description,category:p.category,bundleNames,screenshotPath,
      ...(normalizedType ? { type: normalizedType } : {}),
      ...(p.cpuGrade !== undefined ? { cpuGrade: p.cpuGrade } : {}),
      ...(p.cpuPercent !== undefined ? { cpuPercent: p.cpuPercent } : {}),
      ...(p.installSize !== undefined ? { installSize: p.installSize } : {}),
      ...(aliases ? { aliases } : {}),
      ...(p.bundledFallback ? { bundledFallback: true } : {}),
      url:`https://github.com/alanmarcero/${p.repo}`, ...(typeof p.notice === 'string' ? {notice:p.notice.slice(0,1000)} : {}) };
  });
}

export function findPlugin(plugins, query) {
  if (!Array.isArray(plugins) || typeof query !== 'string' || !query.trim()) return null;
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  return plugins.find(p => p.id === trimmed || p.name === trimmed || p.aliases?.includes(trimmed))
    || plugins.find(p => p.id.toLowerCase() === lower || p.name.toLowerCase() === lower || p.aliases?.some(a => a.toLowerCase() === lower))
    || null;
}
