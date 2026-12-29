import semver from 'semver';

const stripInlineMarkdown = (text: string) =>
  text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();

export function cleanReleaseNoteLines(notes: string): string[] {
  const withoutComments = (notes || '').replace(/<!--[\s\S]*?-->/g, '');
  const lines = withoutComments
    .split(/\r?\n/)
    .map(line =>
      line
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/^\s*>\s?/, '')
        .replace(/\s+in\s+https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/(\d+)\b/gi, ' (#$1)')
        .trimEnd()
    )
    .filter(line => !/^\s*\*\*Full Changelog\*\*:\s*https?:\/\//i.test(line));

  while (lines.length && !lines[0].trim()) lines.shift();
  if (lines.length && /^#\s+\S/.test(lines[0])) {
    lines.shift();
    while (lines.length && !lines[0].trim()) lines.shift();
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines;
}

export function summarizeReleaseNotes(notes: string): string {
  const lines = cleanReleaseNoteLines(notes);
  const parts: string[] = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || /^#{1,6}\s+/.test(trimmed) || /^([-*_])\1{2,}$/.test(trimmed)) continue;
    const text = stripInlineMarkdown(trimmed.replace(/^(?:[-*]|\d+\.)\s+/, ''));
    if (text) parts.push(text);
    if (parts.join(' ').length >= 160) break;
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function hasReleaseNotesContent(notes: string): boolean {
  return cleanReleaseNoteLines(notes).length > 0;
}

export function canonicalVersion(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return semver.valid(trimmed) || trimmed.replace(/^v(?=\d)/i, '');
}

export interface ReleaseNoteTarget {
  role: 'latest' | 'installed' | 'selected';
  tag: string;
  notes: string;
}

export function releaseNoteTargets({
  releases = [],
  installedVersions = [],
  selectedTag,
}: {
  releases?: { tag?: string; notes?: string }[];
  installedVersions?: Array<string | null | undefined>;
  selectedTag?: string;
} = {}): ReleaseNoteTarget[] {
  const list = Array.isArray(releases) ? releases : [];
  const seen = new Set<string>();
  const targets: ReleaseNoteTarget[] = [];
  const find = (tag: string | null | undefined) => {
    const key = canonicalVersion(tag);
    if (!key) return undefined;
    return list.find(release => canonicalVersion(release?.tag) === key);
  };
  const push = (role: ReleaseNoteTarget['role'], release: { tag?: string; notes?: string } | undefined) => {
    if (!release || typeof release.tag !== 'string' || !release.tag) return;
    const key = canonicalVersion(release.tag);
    if (!key || seen.has(key)) return;
    seen.add(key);
    targets.push({ role, tag: release.tag, notes: typeof release.notes === 'string' ? release.notes : '' });
  };
  if (list[0]) push('latest', list[0]);
  for (const version of installedVersions) push('installed', find(version));
  if (selectedTag) push('selected', find(selectedTag));
  return targets;
}

export interface UpdatedPluginNotes {
  id: string;
  name: string;
  fromVersion: string;
  toVersion: string;
  releases: { tag: string; notes: string }[];
}

interface PluginUpdateSnapshot {
  id: string;
  name: string;
  installed: { format: string; version: string | null }[];
  releases: { tag: string; notes: string }[];
}

export function collectUpdatedReleaseNotes(
  before: PluginUpdateSnapshot[],
  after: PluginUpdateSnapshot[],
): UpdatedPluginNotes[] {
  const beforeById = new Map(before.map(plugin => [plugin.id, plugin]));
  return after.flatMap(plugin => {
    const previous = beforeById.get(plugin.id);
    if (!previous || previous.installed.length === 0 || plugin.installed.length === 0) return [];
    const oldVersions = previous.installed.map(item => semver.valid(item.version)).filter((value): value is string => Boolean(value));
    const newVersions = plugin.installed.map(item => semver.valid(item.version)).filter((value): value is string => Boolean(value));
    if (oldVersions.length === 0 || newVersions.length === 0) return [];
    const lowestOld = [...oldVersions].sort(semver.compare)[0];
    const highestNew = [...newVersions].sort(semver.rcompare)[0];
    if (!semver.gt(highestNew, lowestOld)) return [];
    const intermediate = plugin.releases
      .filter(release => {
        const ver = semver.valid(release.tag);
        return Boolean(ver && semver.gt(ver, lowestOld) && semver.lte(ver, highestNew));
      })
      .map(release => ({ tag: release.tag, notes: release.notes }));
    const matchingLatest = plugin.releases.find(release => canonicalVersion(release.tag) === highestNew);
    const fallback = matchingLatest ? [{ tag: matchingLatest.tag, notes: matchingLatest.notes }] : [];
    const releases = intermediate.length > 0 ? intermediate : fallback;
    return [{
      id: plugin.id,
      name: plugin.name,
      fromVersion: lowestOld,
      toVersion: highestNew,
      releases,
    }];
  });
}

export function formatUpdatesAsMarkdown(entries: UpdatedPluginNotes[]): string {
  return entries
    .map(entry => {
      const header = `## ${entry.name} (${entry.fromVersion} → ${entry.toVersion})`;
      const sections = entry.releases
        .filter(release => hasReleaseNotesContent(release.notes))
        .map(release => `### ${release.tag}\n${cleanReleaseNoteLines(release.notes).join('\n')}`);
      const body = sections.join('\n\n') || 'Updated to the latest release.';
      return `${header}\n\n${body}`;
    })
    .join('\n\n');
}
