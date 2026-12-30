import { useCallback, useEffect, useRef, useState } from 'react';
import { gt, valid } from 'semver';
import {
  ArrowDownToLine, ArrowUpDown, ArrowUpRight, AudioLines, Check, CheckCheck, ChevronDown,
  ChevronRight, CircleAlert, CircleCheck, Copy, Cpu, Download, ExternalLink, Eye, EyeOff, Folder, FolderOpen,
  History, Layers, Library, LoaderCircle, Maximize2, Minus, Monitor, Moon, Play, RefreshCw, RotateCcw, Search, Settings2, SlidersHorizontal,
  Sparkles, Sun, Trash2, Upload, WifiOff, X, Zap,
} from 'lucide-react';
import { BrandMark, PluginGlyph } from './pluginIcons';
import { hasReleaseNotesContent, ReleaseNotesBody, releaseNoteTargets, summarizeReleaseNotes } from './ReleaseNotes';
import { collectUpdatedReleaseNotes, formatUpdatesAsMarkdown, type UpdatedPluginNotes } from './releaseNoteText';
import type { AppUpdateInfo, BackupEntry, BackupList, InstalledPlugin, ManagerAPI, ManagerState, PathOption, Plugin, PluginFormat, PluginRelease, PluginType, Progress, Settings, SetupImportResult } from './types';

type View = 'library' | 'installed' | 'updates' | 'settings';
type SortMode = 'catalog' | 'name' | 'cpu-asc' | 'cpu-desc' | 'size-asc' | 'size-desc' | 'updated';
type Busy = { id: string; action: string } | null;
type Notice = { message: string; kind: 'error' | 'success' } | null;
type Theme = 'light' | 'dark' | 'cyberpunk';
const formatVersion = (tag: string) => tag.replace(/^v(?=\d)/, '');
const bundledScreenshotSrc = (repo: string) => `./bundled-screenshots/${encodeURIComponent(repo)}.png`;
const errorMessage = (error: unknown) => error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error);
const platformName = (platform: string) => ({ darwin: 'macOS', win32: 'Windows', linux: 'Linux' })[platform] || platform;
const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
const formatCpuPercent = (percent?: number) => {
  if (percent === undefined || !Number.isFinite(percent) || percent < 0) return '';
  if (percent < 1) return `${percent.toFixed(2)}%`;
  return `${percent.toFixed(1)}%`;
};
const isAvailable = (release?: PluginRelease) => Boolean(release?.assets.some(asset => asset.compatible));
const latestAvailableRelease = (plugin: Plugin) => plugin.releases.find(isAvailable);
const canInstallPlugin = (plugin: Plugin) => plugin.installed.length === 0 && Boolean(latestAvailableRelease(plugin));
const FORMAT_BY_UPPER: Record<string, string> = {
  VST3: 'VST3',
  AU: 'AU',
  LV2: 'LV2',
  CLAP: 'CLAP',
  STANDALONE: 'Standalone',
};
interface PlatformProfile {
  name: string;
  formats: PluginFormat[];
  formatShortLabels: Record<PluginFormat, string>;
  formatFullLabels: Record<PluginFormat, string>;
  supportsDesktopShortcuts: boolean;
  shortcutLabel: string;
  shortcutPluralLabel: string;
  shortcutExtension: string;
  syncShortcutsLabel: string;
  launchButtonLabel: string;
  launchTargetSuffix: string;
  revealFolderLabel: string;
  dawHint: string;
  libraryFootnote: string;
  readOnlyFolderHint: string;
  readOnlyBackupHint: string;
  overrideKindLabel: string;
}

const PLATFORM_UI: Record<string, PlatformProfile> = {
  darwin: {
    name: 'macOS',
    formats: ['VST3', 'AU', 'Standalone'],
    formatShortLabels: { VST3: 'VST3', AU: 'AU', Standalone: 'App (.app)' },
    formatFullLabels: { VST3: 'VST3', AU: 'Audio Units (AU)', Standalone: 'App (.app)' },
    supportsDesktopShortcuts: false,
    shortcutLabel: '',
    shortcutPluralLabel: '',
    shortcutExtension: '',
    syncShortcutsLabel: '',
    launchButtonLabel: 'Open App',
    launchTargetSuffix: '.app',
    revealFolderLabel: 'Reveal in Finder',
    dawHint: 'DAWs scan ~/Library/Audio/Plug-Ins (VST3 and Audio Units); standalone apps install to ~/Applications.',
    libraryFootnote: 'Rescan plugins in your DAW after installing (VST3 & AU). Standalone apps install to ~/Applications.',
    readOnlyFolderHint: 'This folder requires administrator privileges. Choose User folder above or pick a writable folder.',
    readOnlyBackupHint: 'This folder requires administrator privileges. Choose Default or pick a writable folder.',
    overrideKindLabel: 'format',
  },
  win32: {
    name: 'Windows',
    formats: ['VST3', 'Standalone'],
    formatShortLabels: { VST3: 'VST3', AU: 'AU', Standalone: 'Standalone (.exe)' },
    formatFullLabels: { VST3: 'VST3', AU: 'Audio Units (AU)', Standalone: 'Standalone (.exe)' },
    supportsDesktopShortcuts: true,
    shortcutLabel: 'Desktop shortcut',
    shortcutPluralLabel: 'Desktop shortcuts',
    shortcutExtension: '.lnk',
    syncShortcutsLabel: 'Sync shortcuts now',
    launchButtonLabel: 'Launch',
    launchTargetSuffix: '.exe',
    revealFolderLabel: 'Open in File Explorer',
    dawHint: 'Add your VST3 folder to your DAW’s plugin search paths, then rescan.',
    libraryFootnote: 'Rescan VST3 plugins in your DAW after installing.',
    readOnlyFolderHint: 'This folder requires administrator permissions. Choose User folder above or pick a writable folder.',
    readOnlyBackupHint: 'This folder requires administrator permissions. Choose Default or pick a writable folder.',
    overrideKindLabel: 'format or shortcut',
  },
  linux: {
    name: 'Linux',
    formats: ['VST3', 'Standalone'],
    formatShortLabels: { VST3: 'VST3', AU: 'AU', Standalone: 'Standalone' },
    formatFullLabels: { VST3: 'VST3', AU: 'Audio Units (AU)', Standalone: 'Standalone' },
    supportsDesktopShortcuts: true,
    shortcutLabel: 'Desktop launcher',
    shortcutPluralLabel: 'Desktop launchers',
    shortcutExtension: '.desktop',
    syncShortcutsLabel: 'Sync launchers now',
    launchButtonLabel: 'Launch',
    launchTargetSuffix: '',
    revealFolderLabel: 'Open folder',
    dawHint: 'DAWs scan ~/.vst3 for VST3 plugins; standalone binaries install to ~/.local/bin.',
    libraryFootnote: 'Rescan VST3 plugins in your DAW after installing (~/.vst3).',
    readOnlyFolderHint: 'This folder requires root permissions. Choose User folder above or pick a writable folder.',
    readOnlyBackupHint: 'This folder requires root permissions. Choose Default or pick a writable folder.',
    overrideKindLabel: 'format or launcher',
  },
};

const FORMAT_ARIA_NAMES: Record<PluginFormat, string> = {
  VST3: 'VST3',
  AU: 'Audio Units',
  Standalone: 'Standalone',
};
const FALLBACK_PATHS_BY_PLATFORM: Record<string, Record<PluginFormat, string>> = {
  win32: {
    VST3: 'C:\\Program Files\\Common Files\\VST3',
    AU: 'C:\\Program Files\\Common Files\\VST3',
    Standalone: 'C:\\Program Files\\OpenVST Standalone',
  },
  darwin: {
    VST3: '/Library/Audio/Plug-Ins/VST3',
    AU: '/Library/Audio/Plug-Ins/Components',
    Standalone: '/Applications',
  },
  linux: {
    VST3: '/usr/lib/vst3',
    AU: '/usr/lib/vst3',
    Standalone: '/usr/local/bin',
  },
};
const assetFormat = (name: string) => {
  const token = name.match(/(?:^|[-_])(VST3|AU|LV2|CLAP|Standalone)(?:[-_.]|$)/i)?.[1];
  if (!token) return undefined;
  return FORMAT_BY_UPPER[token.toUpperCase()];
};
const releaseSupportsFormat = (release: PluginRelease | undefined, format: PluginFormat) =>
  Boolean(release?.assets.some(asset => asset.compatible && (assetFormat(asset.name) === format || !assetFormat(asset.name))));

function resolveDesiredFormats(plugin: Plugin, settings: Settings): PluginFormat[] {
  const perPlugin = (settings.pluginFormats?.[plugin.id] ?? []).filter(f => plugin.formats.includes(f));
  if (perPlugin.length > 0) return perPlugin;
  const pluginType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
  const perGroup = (settings.groupFormats?.[pluginType] ?? []).filter(f => plugin.formats.includes(f));
  if (perGroup.length > 0) return perGroup;
  const preferred = (settings.preferredFormats ?? ['VST3']).filter(f => plugin.formats.includes(f));
  if (preferred.length > 0) return preferred;
  if (plugin.formats.includes('VST3')) return ['VST3'];
  return plugin.formats.slice(0, 1);
}

function resolvePluginDesktopShortcut(plugin: Plugin, settings: Settings): boolean {
  const pluginOverride = settings.pluginDesktopShortcuts?.[plugin.id];
  if (typeof pluginOverride === 'boolean') return pluginOverride;
  const pluginType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
  const groupOverride = settings.groupDesktopShortcuts?.[pluginType];
  if (typeof groupOverride === 'boolean') return groupOverride;
  return Boolean(settings.createDesktopShortcuts);
}
const PLUGIN_TYPE_ORDER: PluginType[] = ['drum', 'synth', 'fx'];
const PLUGIN_TYPE_LABELS: Record<PluginType, string> = { drum: 'Drum', synth: 'Synth', fx: 'FX' };
const CPU_TIER_BY_GRADE: Record<number, 'low' | 'mid' | 'high'> = {
  1: 'low', 2: 'low', 3: 'low',
  4: 'mid', 5: 'mid', 6: 'mid', 7: 'mid',
  8: 'high', 9: 'high', 10: 'high',
};
const CPU_TIER_LABELS = { low: 'Low', mid: 'Moderate', high: 'High' } as const;
const CPU_SEGMENTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const EMPTY_TITLES: Record<View, string> = {
  library: 'No plugins to show',
  installed: 'Your collection starts here',
  updates: 'You’re up to date',
  settings: 'No plugins to show',
};
const EMPTY_DESCRIPTIONS: Record<View, string> = {
  library: 'Check for updates to load available releases.',
  installed: 'Choose a plugin from the library to install your first audio tool.',
  updates: 'There are no newer releases for your installed plugins.',
  settings: 'Check for updates to load available releases.',
};

function resolveInstallBytes(plugin: Plugin, release?: PluginRelease, formats?: PluginFormat[]): number {
  const installedBytes = plugin.installed.reduce((sum, item) => sum + (item.size ?? 0), 0);
  if (installedBytes > 0 && (!formats || plugin.installed.some(item => formats.includes(item.format)))) {
    if (!formats) return installedBytes;
    const matchedBytes = plugin.installed
      .filter(item => formats.includes(item.format))
      .reduce((sum, item) => sum + (item.size ?? 0), 0);
    if (matchedBytes > 0) return matchedBytes;
  }
  if (plugin.installSize && (!formats || formats.length <= 1)) return plugin.installSize;
  const targetRelease = release ?? latestAvailableRelease(plugin) ?? plugin.releases[0];
  const compatible = targetRelease?.assets.filter(asset => asset.compatible && asset.size > 0) ?? [];
  const matching = compatible.filter(asset => {
    if (!formats?.length) return true;
    const kind = assetFormat(asset.name);
    return !kind || formats.includes(kind as PluginFormat);
  });
  const seenUrls = new Set<string>();
  const assetBytes = matching.reduce((sum, asset) => {
    if (seenUrls.has(asset.url)) return sum;
    seenUrls.add(asset.url);
    return sum + asset.size;
  }, 0);
  if (assetBytes > 0) return assetBytes;
  return plugin.installSize ?? 0;
}

function manageableFormats(plugin: Plugin): PluginFormat[] {
  const release = latestAvailableRelease(plugin);
  if (!release) return [];
  const unmanaged = plugin.installed
    .filter(item => !item.managed && plugin.formats.includes(item.format) && releaseSupportsFormat(release, item.format))
    .map(item => item.format);
  return [...new Set(unmanaged)];
}

const canManagePlugin = (plugin: Plugin) => manageableFormats(plugin).length > 0;

function Github({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 19c-4.3 1.3-4.3-2.2-6-2.7m12 5v-3.9c0-1.1-.4-1.9-.9-2.4 3-.3 6.1-1.5 6.1-6.9 0-1.5-.5-2.7-1.4-3.7.1-.4.6-1.8-.1-3.6 0 0-1.2-.4-3.8 1.4a13 13 0 0 0-6.8 0C5.5.4 4.3.8 4.3.8c-.7 1.8-.2 3.2-.1 3.6a5.4 5.4 0 0 0-1.4 3.7c0 5.4 3.1 6.6 6.1 6.9-.4.4-.8 1.1-.9 2.1v4.2" transform="translate(1 1) scale(.9)" /></svg>;
}

function needsUpdate(installation: InstalledPlugin, release?: PluginRelease): boolean {
  const current = valid(installation.version);
  const latest = release && valid(release.tag);
  return Boolean(isAvailable(release) && releaseSupportsFormat(release, installation.format) && current && latest && gt(latest, current));
}

function hasUpdate(plugin: Plugin): boolean {
  const release = latestAvailableRelease(plugin);
  return plugin.installed.some(installation => needsUpdate(installation, release));
}

function checkedTime(value: ManagerState['lastChecked']) {
  if (!value) return 'Not checked yet';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not checked yet';
  return `Checked ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark size={26} /></span><span>OpenVST<span className="brand-subtitle">Manager</span></span></div>;
}

export function App() {
  const manager = window.manager;
  const [theme, setTheme] = useState<Theme>(() => {
    try { const saved = localStorage.getItem('openvst-theme'); if (saved === 'dark' || saved === 'cyberpunk') return saved; } catch { /* Theme storage is optional. */ }
    return 'light';
  });
  const [state, setState] = useState<ManagerState | null>(null);
  const [loading, setLoading] = useState(Boolean(manager));
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<View>('library');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | PluginType>('all');
  const [category, setCategory] = useState('All categories');
  const [sortBy, setSortBy] = useState<SortMode>('catalog');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [collapsedGroups, setCollapsedGroups] = useState<Partial<Record<PluginType, boolean>>>({});
  const [busy, setBusy] = useState<Busy>(null);
  const operationLock = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [cancelling, setCancelling] = useState(false);
  const [recentUpdates, setRecentUpdates] = useState<UpdatedPluginNotes[]>([]);
  const [showWhatsNewModal, setShowWhatsNewModal] = useState(false);
  const [confirmUninstallAll, setConfirmUninstallAll] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const lastFocusSyncRef = useRef(0);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('openvst-theme', theme); } catch { /* Keep the selected theme for this session. */ }
    void manager?.setTheme?.(theme).catch(() => {});
  }, [theme, manager]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault();
        setView(current => current === 'settings' ? 'library' : 'settings');
        return;
      }
      if (view === 'settings') {
        if (event.key === 'Escape') {
          const target = event.target as HTMLElement | null;
          if (target?.tagName !== 'INPUT' && target?.tagName !== 'SELECT' && target?.tagName !== 'TEXTAREA') {
            event.preventDefault();
            setView('library');
          }
        }
        return;
      }
      const target = event.target as HTMLElement | null;
      const editing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT';
      if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') || (event.key === '/' && !editing)) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (manager && !operationLock.current && (event.key === 'F5' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r'))) {
        event.preventDefault();
        void operate('refresh', 'Checking releases', () => manager.refresh());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, manager]);

  const load = useCallback(async () => {
    if (!manager) return;
    setLoading(true);
    setLoadError('');
    try { setState(await manager.getState()); }
    catch (error) { setLoadError(errorMessage(error)); }
    finally { setLoading(false); }
  }, [manager]);

  useEffect(() => {
    void load();
    if (manager) return manager.onProgress(setProgress);
  }, [load, manager]);

  useEffect(() => {
    if (!manager?.onMenuAction) return;
    return manager.onMenuAction(action => {
      if (action === 'settings') {
        setView('settings');
        return;
      }
      if (action === 'refresh') {
        if (!operationLock.current) void operate('refresh', 'Checking releases', () => manager.refresh());
        return;
      }
      if (action === 'check-app-update' && manager.checkAppUpdate && !operationLock.current) {
        void (async () => {
          const checked = await manager.checkAppUpdate!().catch(error => ({ error: errorMessage(error), available: false, currentVersion: '', latestVersion: '' }));
          const refreshed = await manager.getState().catch(() => null);
          if (refreshed) setState(refreshed);
          if (checked.error) {
            setNotice({ kind: 'error', message: checked.error });
            return;
          }
          if (checked.available) {
            setShowUpdateModal(true);
            return;
          }
          setNotice({ kind: 'success', message: `OpenVST Manager is up to date (v${refreshed?.appVersion || checked.currentVersion}).` });
        })();
      }
    });
  }, [manager]);

  useEffect(() => {
    if (!manager) return;
    const onFocus = () => {
      const now = Date.now();
      if (operationLock.current || document.querySelector('dialog[open]') || now - lastFocusSyncRef.current < 10_000) return;
      lastFocusSyncRef.current = now;
      void manager.getState().then(next => {
        if (!operationLock.current) setState(next);
      }).catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [manager]);

  useEffect(() => {
    if (notice?.kind !== 'success') return;
    const timer = window.setTimeout(() => setNotice(null), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const operate = async (id: string, action: string, operation: () => Promise<ManagerState>, success?: string): Promise<boolean> => {
    if (operationLock.current) return false;
    operationLock.current = true;
    const previousPlugins = state?.plugins ?? [];
    setCancelling(false);
    setBusy({ id, action });
    setProgress(null);
    setNotice(null);
    try {
      const next = await operation();
      setState(next);
      const isPluginMutation = id !== 'refresh' && id !== 'settings' && id !== 'manager-update' && id !== 'check-update';
      if (isPluginMutation && next.settings.showNotesAfterUpdate !== false && previousPlugins.length > 0) {
        const updatedEntries = collectUpdatedReleaseNotes(previousPlugins, next.plugins);
        const withNotes = updatedEntries.some(entry => entry.releases.some(rel => hasReleaseNotesContent(rel.notes)));
        if (updatedEntries.length > 0 && withNotes) setRecentUpdates(updatedEntries);
      }
      if (id === 'refresh' && next.error) setNotice({ message: next.error, kind: 'error' });
      if ((id !== 'refresh' || !next.error) && success) setNotice({ message: success, kind: 'success' });
      return true;
    } catch (error) {
      setNotice({ message: errorMessage(error), kind: 'error' });
      try { if (manager) setState(await manager.getState()); } catch { /* Keep the last known state visible. */ }
      return false;
    } finally {
      operationLock.current = false;
      setCancelling(false);
      setBusy(null);
      setProgress(null);
    }
  };

  const cancelActiveOperation = async () => {
    if (!manager?.cancelOperation || cancelling) return;
    setCancelling(true);
    try { await manager.cancelOperation(); }
    catch { setCancelling(false); }
  };

  const launchStandalone = async (plugin: Plugin) => {
    if (!manager?.launchStandalone) return;
    try {
      await manager.launchStandalone(plugin.id);
      setNotice({ kind: 'success', message: `Launched ${plugin.name}.` });
    } catch (error) {
      setNotice({ kind: 'error', message: errorMessage(error) });
    }
  };
  const launchSelectedStandalone = async () => {
    if (selected) await launchStandalone(selected);
  };
  const installLocalArchive = async (plugin: Plugin) => {
    if (!manager?.installLocalFile || operationLock.current) return;
    operationLock.current = true;
    setBusy({ id: plugin.id, action: 'Installing' });
    setProgress(null);
    setNotice(null);
    try {
      const next = await manager.installLocalFile(plugin.id);
      if (next) {
        setState(next);
        setNotice({ kind: 'success', message: `${plugin.name} installed from local archive.` });
      }
    } catch (error) {
      setNotice({ kind: 'error', message: errorMessage(error) });
    } finally {
      operationLock.current = false;
      setBusy(null);
      setProgress(null);
    }
  };
  const installSelectedLocalArchive = async () => {
    if (selected) await installLocalArchive(selected);
  };

  const openExternal = async (url: string) => {
    if (!manager) return;
    try { await manager.openExternal(url); }
    catch (error) { setNotice({ kind: 'error', message: errorMessage(error) }); }
  };

  const openFolder = async (folder: string) => {
    if (!manager?.openFolder) return;
    try { await manager.openFolder(folder); }
    catch (error) { setNotice({ kind: 'error', message: errorMessage(error) }); }
  };

  const plugins = state?.plugins ?? [];
  const updateCount = plugins.filter(hasUpdate).length;
  const installedCount = plugins.filter(plugin => plugin.installed.length > 0).length;
  const installedDiskLabel = formatBytes(plugins.flatMap(plugin => plugin.installed).reduce((sum, item) => sum + (item.size ?? 0), 0));
  const uninstalledCount = plugins.filter(canInstallPlugin).length;
  const manageableCount = plugins.filter(canManagePlugin).length;
  const isInstallingAll = busy?.id === 'all' && (busy?.action?.toLowerCase().includes('install') || progress?.phase === 'installing');
  const isManagingAll = busy?.id === 'all' && (busy?.action?.toLowerCase().includes('manag') || progress?.phase === 'managing');
  const isUpdatingAll = busy?.id === 'all' && (busy?.action?.toLowerCase().includes('updat') || progress?.phase === 'updating');
  const isSingleBusy = busy !== null && busy.id !== 'all' && busy.id !== 'refresh' && busy.id !== 'settings';
  const activePercent = typeof progress?.percent === 'number' ? Math.min(100, Math.max(0, progress.percent)) : undefined;
  const tabPlugins = plugins.filter(plugin => {
    if (view === 'installed') return plugin.installed.length > 0;
    if (view === 'updates') return hasUpdate(plugin);
    return true;
  });
  const queryTokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = tabPlugins.filter(plugin => {
    const pluginType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
    if (typeFilter !== 'all' && pluginType !== typeFilter) return false;
    if (category !== 'All categories' && plugin.category !== category) return false;
    if (queryTokens.length === 0) return true;
    const requiresRom = /^Requires user-supplied/i.test(plugin.notice ?? '');
    const searchText = [
      plugin.name,
      plugin.id,
      plugin.description,
      plugin.notice ?? '',
      requiresRom ? 'rom required' : 'ready',
      plugin.category,
      PLUGIN_TYPE_LABELS[pluginType],
      plugin.cpuGrade ? `cpu ${plugin.cpuGrade}` : '',
      formatCpuPercent(plugin.cpuPercent),
      ...(plugin.aliases ?? []),
      ...plugin.installed.map(item => item.format),
    ].join(' ').toLowerCase();
    return queryTokens.every(token => searchText.includes(token));
  });
  const sortedVisible = sortBy === 'catalog'
    ? visible
    : [...visible].sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'cpu-asc') return (a.cpuGrade ?? 0) - (b.cpuGrade ?? 0) || (a.cpuPercent ?? 0) - (b.cpuPercent ?? 0) || a.name.localeCompare(b.name);
        if (sortBy === 'cpu-desc') return (b.cpuGrade ?? 0) - (a.cpuGrade ?? 0) || (b.cpuPercent ?? 0) - (a.cpuPercent ?? 0) || a.name.localeCompare(b.name);
        if (sortBy === 'size-asc') return resolveInstallBytes(a) - resolveInstallBytes(b) || a.name.localeCompare(b.name);
        if (sortBy === 'size-desc') return resolveInstallBytes(b) - resolveInstallBytes(a) || a.name.localeCompare(b.name);
        const aTime = Date.parse(a.releases[0]?.publishedAt || '') || 0;
        const bTime = Date.parse(b.releases[0]?.publishedAt || '') || 0;
        return bTime - aTime || a.name.localeCompare(b.name);
      });
  const platformProfile = PLATFORM_UI[state?.platform ?? 'linux'] ?? PLATFORM_UI.linux;
  const platformFormatList = platformProfile.formats;
  const hasActiveFilter = Boolean(query.trim()) || category !== 'All categories' || typeFilter !== 'all';
  const pluginGroups = PLUGIN_TYPE_ORDER.flatMap(groupType => {
    const groupItems = sortedVisible.filter(plugin => (plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx')) === groupType);
    if (groupItems.length === 0) return [];
    const allInGroup = plugins.filter(plugin => (plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx')) === groupType);
    const activeGroupPlugins = state ? allInGroup : [];
    const formatCounts: Record<PluginFormat, number> = { VST3: 0, AU: 0, Standalone: 0 };
    activeGroupPlugins.forEach(plugin => {
      const desired = resolveDesiredFormats(plugin, state!.settings);
      if (desired.includes('VST3')) formatCounts.VST3 += 1;
      if (desired.includes('AU')) formatCounts.AU += 1;
      if (desired.includes('Standalone')) formatCounts.Standalone += 1;
    });
    const formatToggles = platformFormatList.map(format => {
      const enabledCount = formatCounts[format];
      const isAll = allInGroup.length > 0 && enabledCount === allInGroup.length;
      const partialState: 'none' | 'some' = enabledCount > 0 ? 'some' : 'none';
      const triState: 'none' | 'some' | 'all' = isAll ? 'all' : partialState;
      return { format, enabledCount, state: triState };
    });
    const shortcutEnabledCount = activeGroupPlugins.filter(plugin => resolvePluginDesktopShortcut(plugin, state!.settings)).length;
    const isAllShortcut = allInGroup.length > 0 && shortcutEnabledCount === allInGroup.length;
    const partialOrNone: 'none' | 'some' = shortcutEnabledCount > 0 ? 'some' : 'none';
    const shortcutState: 'none' | 'some' | 'all' = isAllShortcut ? 'all' : partialOrNone;
    const standaloneInstalledCount = allInGroup.filter(plugin => plugin.installed.some(item => item.format === 'Standalone')).length;
    const installed = groupItems.filter(plugin => plugin.installed.length > 0);
    const notInstalled = groupItems.filter(plugin => plugin.installed.length === 0);
    const groupInstallableCount = allInGroup.filter(canInstallPlugin).length;
    const groupUpdateCount = allInGroup.filter(hasUpdate).length;
    return [{
      type: groupType,
      title: PLUGIN_TYPE_LABELS[groupType],
      total: groupItems.length,
      allInGroupCount: allInGroup.length,
      formatToggles,
      shortcutEnabledCount,
      shortcutState,
      standaloneInstalledCount,
      installableCount: groupInstallableCount,
      updateCount: groupUpdateCount,
      installed,
      notInstalled,
      installedSizeLabel: formatBytes(installed.reduce((sum, item) => sum + resolveInstallBytes(item), 0)),
      notInstalledSizeLabel: formatBytes(notInstalled.reduce((sum, item) => sum + resolveInstallBytes(item), 0)),
      showInstalled: view !== 'library' || !hasActiveFilter || installed.length > 0,
      showNotInstalled: view === 'library' && (!hasActiveFilter || notInstalled.length > 0),
    }];
  });
  const orderedVisible = pluginGroups.flatMap(group => [...group.installed, ...group.notInstalled]);
  const rowIndexById = new Map(orderedVisible.map((plugin, idx) => [plugin.id, idx]));
  const selected = orderedVisible.find(plugin => plugin.id === selectedId) ?? orderedVisible[0];
  const savedPreferredFormats = (state?.settings.preferredFormats ?? ['VST3']).filter(format => platformFormatList.includes(format));
  const defaultGlobalFormat = platformFormatList.slice(0, 1);
  const effectiveGlobalFormats = savedPreferredFormats.length > 0 ? savedPreferredFormats : defaultGlobalFormat;
  const supportsDesktopShortcuts = platformProfile.supportsDesktopShortcuts;
  const globalStandaloneSelected = effectiveGlobalFormats.includes('Standalone');
  const globalDesktopShortcuts = Boolean(state?.settings.createDesktopShortcuts);
  const shortcutOverrideMap = supportsDesktopShortcuts ? (state?.settings.pluginDesktopShortcuts ?? {}) : {};
  const groupFormatOverrideMap = state?.settings.groupFormats ?? {};
  const groupShortcutOverrideMap = supportsDesktopShortcuts ? (state?.settings.groupDesktopShortcuts ?? {}) : {};
  const customOverrideCount = new Set([
    ...Object.keys(state?.settings.pluginFormats ?? {}),
    ...Object.keys(shortcutOverrideMap),
    ...Object.keys(groupFormatOverrideMap).map(groupType => `group-format:${groupType}`),
    ...Object.keys(groupShortcutOverrideMap).map(groupType => `group-shortcut:${groupType}`),
  ]).size;
  const activeSettings = state?.settings;
  const missingFormatPlugins = plugins.filter(plugin => {
    if (!activeSettings || plugin.installed.length === 0) return false;
    const release = latestAvailableRelease(plugin);
    if (!release) return false;
    const installedFormats = plugin.installed.map(item => item.format);
    const desired = resolveDesiredFormats(plugin, activeSettings).filter(format => releaseSupportsFormat(release, format));
    return desired.some(format => !installedFormats.includes(format));
  });
  const showRowNotes = view === 'updates' || view === 'installed';
  const updatesWithNotes = showRowNotes
    ? orderedVisible.filter(plugin => releaseNoteTargets({
        releases: plugin.releases,
        installedVersions: plugin.installed.map(item => item.version),
      }).some(target => hasReleaseNotesContent(target.notes)))
    : [];
  const allNotesExpanded = updatesWithNotes.length > 0 && updatesWithNotes.every(plugin => Boolean(expandedNotes[plugin.id]));
  const categories = [...new Set(plugins.map(plugin => plugin.category))].sort();
  const categoryCounts = new Map<string, number>();
  const typeCounts: Record<PluginType, number> = { drum: 0, synth: 0, fx: 0 };
  tabPlugins.forEach(plugin => {
    categoryCounts.set(plugin.category, (categoryCounts.get(plugin.category) ?? 0) + 1);
    const pluginType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
    typeCounts[pluginType] += 1;
  });
  const viewTitle = { library: 'Library', installed: 'Installed', updates: 'Updates', settings: 'Settings' }[view];
  const installedSubtitle = installedDiskLabel ? `Plugins on this computer · ${installedDiskLabel} on disk.` : 'Plugins on this computer.';
  const viewSubtitle = {
    library: 'Audio tools by Alan Marcero.',
    installed: installedSubtitle,
    updates: 'New releases for installed plugins.',
    settings: 'Plugin folders and release preferences.',
  }[view];

  const navigate = (next: View) => { setView(next); setQuery(''); setTypeFilter('all'); setCategory('All categories'); setRecentUpdates([]); };
  const saveFormatPatch = (patch: Partial<Settings>, successMessage?: string) => {
    if (!manager || operationLock.current) return;
    void manager.saveSettings(patch).then(next => {
      if (!operationLock.current) setState(next);
      if (successMessage) setNotice({ kind: 'success', message: successMessage });
    }).catch(error => {
      setNotice({ kind: 'error', message: errorMessage(error) });
    });
  };
  const toggleGlobalFormat = (format: PluginFormat) => {
    const withoutFormat = effectiveGlobalFormats.filter(item => item !== format);
    const withFormat = platformFormatList.filter(item => effectiveGlobalFormats.includes(item) || item === format);
    const nextFormats = effectiveGlobalFormats.includes(format) ? withoutFormat : withFormat;
    if (nextFormats.length === 0) return;
    saveFormatPatch({ preferredFormats: nextFormats });
  };
  const toggleGlobalDesktopShortcuts = () => {
    saveFormatPatch({ createDesktopShortcuts: !globalDesktopShortcuts });
  };
  const toggleGroupFormat = (groupType: PluginType, format: PluginFormat, nextEnabled: boolean) => {
    if (!state) return;
    const groupTitle = PLUGIN_TYPE_LABELS[groupType];
    const groupPlugins = plugins.filter(plugin => (plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx')) === groupType);
    const groupIds = new Set(groupPlugins.map(plugin => plugin.id));
    const nextPluginFormats: Record<string, PluginFormat[]> = {};
    const existingPluginFormats = state.settings.pluginFormats ?? {};
    Object.keys(existingPluginFormats).forEach(pluginId => {
      if (!groupIds.has(pluginId)) nextPluginFormats[pluginId] = existingPluginFormats[pluginId];
    });
    const baseFormats = (state.settings.groupFormats?.[groupType] ?? effectiveGlobalFormats).filter(item => platformFormatList.includes(item));
    const withoutFormat = baseFormats.filter(item => item !== format);
    if (!nextEnabled && withoutFormat.length === 0) return;
    const withFormat = platformFormatList.filter(item => baseFormats.includes(item) || item === format);
    const nextFormats = nextEnabled ? withFormat : withoutFormat;
    const nextGroupFormats: Partial<Record<PluginType, PluginFormat[]>> = {
      ...(state.settings.groupFormats ?? {}),
      [groupType]: nextFormats,
    };
    const formatName = platformProfile.formatShortLabels[format];
    const message = nextEnabled
      ? `Enabled ${formatName} for all ${groupTitle} plugins.`
      : `Disabled ${formatName} for ${groupTitle} plugins.`;
    saveFormatPatch({ groupFormats: nextGroupFormats, pluginFormats: nextPluginFormats }, message);
  };
  const toggleGroupDesktopShortcuts = (groupType: PluginType, nextEnabled: boolean) => {
    if (!state) return;
    const groupTitle = PLUGIN_TYPE_LABELS[groupType];
    const groupPlugins = plugins.filter(plugin => (plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx')) === groupType);
    const groupIds = new Set(groupPlugins.map(plugin => plugin.id));
    const nextPluginShortcuts: Record<string, boolean> = {};
    const existingPluginShortcuts = state.settings.pluginDesktopShortcuts ?? {};
    Object.keys(existingPluginShortcuts).forEach(pluginId => {
      if (!groupIds.has(pluginId)) nextPluginShortcuts[pluginId] = existingPluginShortcuts[pluginId];
    });
    const nextGroupShortcuts: Partial<Record<PluginType, boolean>> = {
      ...(state.settings.groupDesktopShortcuts ?? {}),
      [groupType]: nextEnabled,
    };
    const standaloneCount = groupPlugins.filter(plugin => plugin.installed.some(item => item.format === 'Standalone')).length;
    const pluralNoun = platformProfile.shortcutPluralLabel.toLowerCase();
    const standaloneLabel = platformProfile.formatShortLabels.Standalone;
    const enabledMessage = standaloneCount > 0
      ? `Created ${groupTitle} ${pluralNoun} (${standaloneCount} installed ${standaloneLabel}).`
      : `${groupTitle} ${pluralNoun} enabled for ${standaloneLabel} installs.`;
    const statusMessage = nextEnabled ? enabledMessage : `Removed ${groupTitle} ${pluralNoun}.`;
    saveFormatPatch({ groupDesktopShortcuts: nextGroupShortcuts, pluginDesktopShortcuts: nextPluginShortcuts }, statusMessage);
  };
  const resetAllCustomOverrides = () => {
    const patch: Partial<Settings> = supportsDesktopShortcuts
      ? { groupFormats: {}, pluginFormats: {}, groupDesktopShortcuts: {}, pluginDesktopShortcuts: {} }
      : { groupFormats: {}, pluginFormats: {} };
    saveFormatPatch(patch);
  };
  const togglePluginFormat = (plugin: Plugin, format: PluginFormat) => {
    if (!state) return;
    const current = resolveDesiredFormats(plugin, state.settings);
    const withoutFormat = current.filter(item => item !== format);
    const withFormat = plugin.formats.filter(item => current.includes(item) || item === format);
    const nextFormats = current.includes(format) ? withoutFormat : withFormat;
    if (nextFormats.length === 0) return;
    const nextMap: Record<string, PluginFormat[]> = { ...(state.settings.pluginFormats ?? {}), [plugin.id]: nextFormats };
    saveFormatPatch({ pluginFormats: nextMap });
  };
  const togglePluginDesktopShortcut = (pluginId: string, nextValue: boolean) => {
    if (!state) return;
    const nextMap: Record<string, boolean> = { ...(state.settings.pluginDesktopShortcuts ?? {}), [pluginId]: nextValue };
    saveFormatPatch({ pluginDesktopShortcuts: nextMap });
  };
  const resetPluginOverrides = (pluginId: string) => {
    if (!state) return;
    const nextFormats: Record<string, PluginFormat[]> = { ...(state.settings.pluginFormats ?? {}) };
    delete nextFormats[pluginId];
    const nextShortcuts: Record<string, boolean> = { ...(state.settings.pluginDesktopShortcuts ?? {}) };
    delete nextShortcuts[pluginId];
    const patch: Partial<Settings> = supportsDesktopShortcuts
      ? { pluginFormats: nextFormats, pluginDesktopShortcuts: nextShortcuts }
      : { pluginFormats: nextFormats };
    saveFormatPatch(patch);
  };
  const installGroup = async (groupType: PluginType, groupTitle: string) => {
    if (!manager || !state) return;
    const toInstall = plugins.filter(plugin => {
      const pluginType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
      return pluginType === groupType && canInstallPlugin(plugin);
    });
    if (toInstall.length === 0) return;
    await operate('all', `Installing ${groupTitle} plugins`, async () => {
      if (manager.installAll) return await manager.installAll({ type: groupType });
      return await toInstall.reduce<Promise<ManagerState>>(async (previous, plugin, index) => {
        const current = await previous;
        const release = latestAvailableRelease(plugin);
        const formats = resolveDesiredFormats(plugin, state.settings).filter(f => releaseSupportsFormat(release, f));
        if (!release || formats.length === 0) return current;
        setProgress({
          id: plugin.id,
          phase: 'installing',
          message: `Installing ${plugin.name} (${index + 1} of ${toInstall.length})`,
          percent: Math.round((index / toInstall.length) * 100),
        });
        return await manager.install({ id: plugin.id, tag: release.tag, formats });
      }, Promise.resolve(state));
    }, `${groupTitle} plugins installed.`);
  };
  const updateGroup = async (groupType: PluginType, groupTitle: string) => {
    if (!manager || !state) return;
    const toUpdate = plugins.filter(plugin => {
      const pluginType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
      return pluginType === groupType && hasUpdate(plugin);
    });
    if (toUpdate.length === 0) return;
    await operate('all', `Updating ${groupTitle} plugins`, async () => {
      if (manager.updateAll) return await manager.updateAll({ type: groupType });
      return await toUpdate.reduce<Promise<ManagerState>>(async (previous, plugin, index) => {
        const current = await previous;
        const release = latestAvailableRelease(plugin) ?? plugin.releases[0];
        const formats = plugin.installed.filter(item => needsUpdate(item, release)).map(item => item.format);
        if (!release || formats.length === 0) return current;
        const hasUnmanaged = formats.some(f => plugin.installed.some(i => i.format === f && !i.managed));
        setProgress({
          id: plugin.id,
          phase: 'updating',
          message: `Updating ${plugin.name} (${index + 1} of ${toUpdate.length})`,
          percent: Math.round((index / toUpdate.length) * 100),
        });
        return await manager.install({ id: plugin.id, tag: release.tag, formats, ...(hasUnmanaged ? { overwrite: true } : {}) });
      }, Promise.resolve(state));
    }, `${groupTitle} plugins are up to date.`);
  };
  const installMissingFormats = async () => {
    if (!manager || !state || missingFormatPlugins.length === 0) return;
    await operate('all', 'Installing missing formats', async () => {
      if (manager.installAll) return await manager.installAll({ missingOnly: true });
      return await missingFormatPlugins.reduce<Promise<ManagerState>>(async (previous, plugin, index) => {
        const current = await previous;
        const release = latestAvailableRelease(plugin);
        if (!release) return current;
        const installedFormats = plugin.installed.map(item => item.format);
        const formatsToInstall = resolveDesiredFormats(plugin, state.settings)
          .filter(format => releaseSupportsFormat(release, format) && !installedFormats.includes(format));
        if (formatsToInstall.length === 0) return current;
        setProgress({
          id: plugin.id,
          phase: 'installing',
          message: `Installing ${plugin.name} (${index + 1} of ${missingFormatPlugins.length})`,
          percent: Math.round((index / missingFormatPlugins.length) * 100),
        });
        return await manager.install({ id: plugin.id, tag: release.tag, formats: formatsToInstall, overwrite: true });
      }, Promise.resolve(state));
    }, 'Selected formats installed.');
  };
  const installAll = async () => {
    if (!manager) return;
    const toInstall = plugins.filter(canInstallPlugin);
    if (toInstall.length === 0) return;
    await operate('all', 'Installing all plugins', async () => {
      if (manager.installAll) {
        return await manager.installAll();
      }
      let next = state!;
      for (const [index, plugin] of toInstall.entries()) {
        const release = latestAvailableRelease(plugin);
        const formats = resolveDesiredFormats(plugin, state!.settings).filter(f => releaseSupportsFormat(release, f));
        if (formats.length && release) {
          const basePct = Math.round((index / toInstall.length) * 100);
          setProgress({
            id: plugin.id,
            phase: 'installing',
            message: `Installing ${plugin.name} (${index + 1} of ${toInstall.length})`,
            percent: basePct,
          });
          next = await manager.install({ id: plugin.id, tag: release.tag, formats });
          setProgress({
            id: plugin.id,
            phase: 'installing',
            message: `Installed ${plugin.name} (${index + 1} of ${toInstall.length})`,
            percent: Math.round(((index + 1) / toInstall.length) * 100),
          });
        }
      }
      return next;
    }, 'All plugins installed.');
  };
  const manageAll = async () => {
    if (!manager) return;
    const candidates = plugins.filter(canManagePlugin);
    if (candidates.length === 0) return;
    await operate('all', 'Managing unmanaged plugins', async () => {
      if (manager.manageAll) {
        return await manager.manageAll();
      }
      return await candidates.reduce<Promise<ManagerState>>(async (previous, plugin, index) => {
        const current = await previous;
        const release = latestAvailableRelease(plugin);
        const formats = manageableFormats(plugin);
        if (!release || formats.length === 0) return current;
        setProgress({
          id: plugin.id,
          phase: 'managing',
          message: `Managing ${plugin.name} (${index + 1} of ${candidates.length})`,
          percent: Math.round((index / candidates.length) * 100),
        });
        const next = await manager.install({ id: plugin.id, tag: release.tag, formats, overwrite: true });
        setProgress({
          id: plugin.id,
          phase: 'managing',
          message: `Managed ${plugin.name} (${index + 1} of ${candidates.length})`,
          percent: Math.round(((index + 1) / candidates.length) * 100),
        });
        return next;
      }, Promise.resolve(state!));
    }, 'All unmanaged plugins are now managed.');
  };
  const updateAll = async () => {
    if (!manager) return;
    const updates = plugins.filter(hasUpdate);
    if (updates.length === 0) return;
    await operate('all', 'Updating plugins', async () => {
      if (manager.updateAll) {
        return await manager.updateAll();
      }
      let next = state!;
      for (const [index, plugin] of updates.entries()) {
        const release = latestAvailableRelease(plugin) ?? plugin.releases[0];
        const formats = plugin.installed.filter(item => needsUpdate(item, release)).map(item => item.format);
        const hasUnmanaged = formats.some(f => plugin.installed.some(i => i.format === f && !i.managed));
        if (formats.length && release) {
          const basePct = Math.round((index / updates.length) * 100);
          setProgress({
            id: plugin.id,
            phase: 'updating',
            message: `Updating ${plugin.name} (${index + 1} of ${updates.length})`,
            percent: basePct,
          });
          next = await manager.install({ id: plugin.id, tag: release.tag, formats, ...(hasUnmanaged ? { overwrite: true } : {}) });
          setProgress({
            id: plugin.id,
            phase: 'updating',
            message: `Updated ${plugin.name} (${index + 1} of ${updates.length})`,
            percent: Math.round(((index + 1) / updates.length) * 100),
          });
        }
      }
      return next;
    }, 'Your plugins are up to date.');
  };
  const uninstallAll = async () => {
    if (!manager) return;
    const installed = plugins.filter(plugin => plugin.installed.length > 0);
    if (installed.length === 0) return;
    await operate('all', 'Removing all plugins', async () => {
      if (manager.uninstallAll) {
        return await manager.uninstallAll();
      }
      let next = state!;
      for (const plugin of installed) {
        const formats = plugin.installed.map(item => item.format);
        if (formats.length) {
          next = await manager.uninstall({ id: plugin.id, formats, unmanaged: true });
        }
      }
      return next;
    }, 'All installed plugins removed.');
  };

  const installManagerUpdate = async () => {
    if (!manager?.installAppUpdate) return;
    let launched = true;
    let installerPath = '';
    const ok = await operate('manager-update', 'Updating manager', async () => {
      const result = await manager.installAppUpdate!();
      launched = result?.launched !== false;
      installerPath = result?.installerPath || '';
      return state!;
    });
    if (ok) {
      if (!launched) setShowUpdateModal(false);
      setNotice({
        kind: 'success',
        message: launched
          ? 'Update installer launched. Exiting to complete installation…'
          : `Update downloaded to ${installerPath || 'downloads folder'}.`,
      });
    }
  };

  const showToolbar = !(
    (view === 'installed' && installedCount === 0)
    || (view === 'updates' && updateCount === 0)
  );

  return <div className="app-shell">
    <aside className="sidebar" aria-label="Main navigation">
      <Brand />
      <div className="sidebar-content">
        <p className="nav-heading">Collection</p>
        <nav className="primary-nav">
          <button className={`nav-item ${view === 'library' ? 'active' : ''}`} aria-label="All plugins" aria-current={view === 'library' ? 'page' : undefined} title="Show all plugins in the catalog" onClick={() => navigate('library')}><Library size={18} /><span>All plugins</span>{state && <span className="nav-count">{plugins.length}</span>}</button>
          <button className={`nav-item ${view === 'installed' ? 'active' : ''}`} aria-label="Installed plugins" aria-current={view === 'installed' ? 'page' : undefined} title="Show installed plugins" onClick={() => navigate('installed')}><ArrowDownToLine size={18} /><span>Installed</span>{state && installedCount > 0 && <span className="nav-count">{installedCount}</span>}</button>
          <button className={`nav-item ${view === 'updates' ? 'active' : ''}`} aria-label="Updates" aria-current={view === 'updates' ? 'page' : undefined} title="Show plugins with updates available" onClick={() => navigate('updates')}><RefreshCw size={17} /><span>Updates</span>{updateCount > 0 && <span className="nav-count update-count">{updateCount}</span>}</button>
        </nav>
      </div>
      <div className="sidebar-footer">
        <button className={`nav-item ${view === 'settings' ? 'active' : ''}`} aria-label="Settings" aria-current={view === 'settings' ? 'page' : undefined} title="Open folder, format, and update settings" onClick={() => navigate('settings')}><Settings2 size={18} /><span>Settings</span></button>
        <button className="nav-item source-link" aria-label="View on GitHub" title="Open the OpenVST Manager repository on GitHub" onClick={() => void openExternal('https://github.com/alanmarcero/alan-m-OpenVSTManager')} disabled={!manager}><Github size={17} /><span>View on GitHub</span><ArrowUpRight size={13} /></button>
        <div className="app-version">OpenVST Manager{state?.appVersion ? ` ${state.appVersion}` : ''}{state?.platform ? ` · ${platformProfile.name}` : ''}</div>
      </div>
    </aside>

    <main className={`main-content ${view === 'settings' ? 'settings-view' : ''}`}>
      <header className="page-header">
        <div className="header-copy">
          <h1>{viewTitle}</h1>
          <p>{viewSubtitle}</p>
        </div>
        {view !== 'settings' && <img className="header-art" src={theme === 'cyberpunk' ? './artwork/cyberpunk-signal.png' : './artwork/signal-sculpture.png'} alt="" />}
        <div className="header-actions">
          <div className="theme-toggle" role="group" aria-label="Appearance">
            <button aria-pressed={theme === 'light'} title="Switch to Light theme" onClick={() => setTheme('light')}><Sun size={13} />Light</button>
            <button aria-pressed={theme === 'dark'} title="Switch to Dark theme" onClick={() => setTheme('dark')}><Moon size={13} />Dark</button>
            <button aria-pressed={theme === 'cyberpunk'} title="Switch to Cyberpunk theme" onClick={() => setTheme('cyberpunk')}><Zap size={13} />Cyberpunk</button>
          </div>
          {state?.appUpdate?.available && (
            <button className="button button-update" title="Review and install OpenVST Manager update" onClick={() => setShowUpdateModal(true)}>
              <Sparkles size={14} />Update to v{state.appUpdate.latestVersion}
            </button>
          )}
          {state && view !== 'settings' && <>
            <button className="button button-quiet refresh-button" title="Refresh catalog and release metadata from GitHub" disabled={Boolean(busy)} onClick={() => void operate('refresh', 'Checking releases', () => manager!.refresh())}>
              <RefreshCw size={15} className={busy?.id === 'refresh' ? 'spin' : ''} />Check for updates
            </button>
            <span className="last-checked">{state.offline ? (state.lastChecked ? `Offline · ${checkedTime(state.lastChecked).replace(/^Checked /, 'saved ')}` : 'Offline · saved releases') : checkedTime(state.lastChecked)}</span>
          </>}
        </div>
      </header>

      {!manager ? <div className="state-screen"><span className="state-symbol"><Monitor size={31} strokeWidth={1.5} /></span><h2>Made for your desktop</h2><p>OpenVST Manager installs audio plugins on your computer. Open the desktop app to browse releases and manage your collection.</p><span className="state-footnote">Available for Windows, macOS, and Linux.</span></div>
        : loading ? <div className="loading-layout" role="status" aria-label="Loading plugin library"><div className="loading-toolbar" /><div className="loading-rows">{Array.from({ length: 7 }, (_, index) => <div className="loading-row" key={index}><i /><span /><b /></div>)}</div><p><LoaderCircle className="spin" size={15} />Loading your collection</p></div>
          : loadError || !state ? <div className="state-screen"><span className="state-symbol"><CircleAlert size={31} strokeWidth={1.5} /></span><h2>Couldn’t open your library</h2><p>{loadError || 'The desktop app did not return a library.'}</p><button className="button button-primary" title="Reload the plugin library" onClick={() => void load()}>Try again</button></div>
            : <>
              {(state.offline || state.error) && <div className="connection-notice" role="status">{state.offline ? <WifiOff size={17} /> : <CircleAlert size={17} />}<span>{state.error || 'You’re offline. Showing your saved releases; reconnect to check for updates.'}</span>{!state.offline && view !== 'settings' && /Settings/i.test(state.error || '') && <button type="button" className="button button-secondary button-small notice-action" title="Open Settings to add a GitHub token" onClick={() => navigate('settings')}>Open Settings</button>}</div>}
              {view === 'settings' ? <SettingsPanel key={JSON.stringify(state.settings)} state={state} manager={manager} busy={busy} save={settings => operate('settings', 'Saving settings', () => manager.saveSettings(settings), 'Settings saved.')} onStateChange={setState} onError={message => setNotice({ kind: 'error', message })} onNotice={setNotice} openExternal={openExternal} onOpenFolder={manager.openFolder ? openFolder : undefined} onInstallManagerUpdate={installManagerUpdate} operate={operate} />
                : <>
                  {showToolbar && <section className="library-toolbar" aria-label="Filter plugins"><div className="toolbar-filters"><div className="search-field"><Search size={17} /><input ref={searchInputRef} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape' && query) { event.stopPropagation(); setQuery(''); } }} placeholder="Search plugins" aria-label="Search plugins" title="Filter plugins by name, type, alias, format, or ROM requirement" />{query && <button className="icon-button clear-search" aria-label="Clear search" title="Clear search text" onClick={() => setQuery('')}><X size={14} /></button>}</div><div className="category-select type-select"><Layers size={14} /><select aria-label="Plugin type" title="Filter plugins by type" value={typeFilter} onChange={event => setTypeFilter(event.target.value as 'all' | PluginType)}><option value="all">All types</option>{PLUGIN_TYPE_ORDER.map(item => <option key={item} value={item}>{PLUGIN_TYPE_LABELS[item]} ({typeCounts[item]})</option>)}</select><ChevronDown size={13} /></div><div className="category-select"><SlidersHorizontal size={15} /><select aria-label="Category" title="Filter plugins by category" value={category} onChange={event => setCategory(event.target.value)}><option value="All categories">All categories</option>{categories.map(item => <option key={item} value={item}>{item} ({categoryCounts.get(item) ?? 0})</option>)}</select><ChevronDown size={13} /></div><div className="category-select sort-select"><ArrowUpDown size={14} /><select aria-label="Sort" title="Change plugin sort order" value={sortBy} onChange={event => setSortBy(event.target.value as SortMode)}><option value="catalog">Default order</option><option value="name">Name (A–Z)</option><option value="cpu-asc">CPU (1–10)</option><option value="cpu-desc">CPU (10–1)</option><option value="size-asc">Size (Smallest)</option><option value="size-desc">Size (Largest)</option><option value="updated">Recently updated</option></select><ChevronDown size={13} /></div></div><div className="toolbar-actions">{uninstalledCount > 0 && view === 'library' && <button className="button button-primary install-all" title={`Install ${uninstalledCount} uninstalled plugins`} disabled={Boolean(busy)} onClick={() => void installAll()}>{isInstallingAll ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}{isInstallingAll ? 'Installing all…' : 'Install all'}</button>}{manageableCount > 0 && (view === 'library' || view === 'installed') && <button className={`button ${(uninstalledCount > 0 && view === 'library') || updateCount > 0 ? 'button-secondary' : 'button-primary'} manage-all`} title={`Manage ${manageableCount} unmanaged plugin${manageableCount === 1 ? '' : 's'}`} disabled={Boolean(busy)} onClick={() => void manageAll()}>{isManagingAll ? <LoaderCircle size={15} className="spin" /> : <CheckCheck size={15} />}{isManagingAll ? 'Managing all…' : 'Manage all plugins'}</button>}{updateCount > 0 && (view === 'updates' || view === 'installed' || view === 'library') && <button className={`button ${uninstalledCount > 0 && view === 'library' ? 'button-secondary' : 'button-primary'} update-all`} title={`Update ${updateCount} plugins`} disabled={Boolean(busy)} onClick={() => void updateAll()}>{isUpdatingAll ? <LoaderCircle size={15} className="spin" /> : (uninstalledCount > 0 && view === 'library' ? <RefreshCw size={14} /> : <Download size={15} />)}{isUpdatingAll ? 'Updating all…' : 'Update all'}</button>}{installedCount > 0 && (view === 'installed' || view === 'updates') && <button className="button button-danger uninstall-all" title="Remove all installed plugins" disabled={Boolean(busy)} onClick={() => setConfirmUninstallAll(true)}><Trash2 size={15} />Uninstall all</button>}<span className="result-count">{orderedVisible.length}{orderedVisible.length !== tabPlugins.length ? ` of ${tabPlugins.length}` : ''} {orderedVisible.length === 1 && orderedVisible.length === tabPlugins.length ? 'plugin' : 'plugins'}</span></div></section>}
                  {(busy?.id === 'all' || isSingleBusy) && (
                    <div className="active-progress-banner" role="status" aria-label="Operation progress">
                      <div className="active-progress-header">
                        <div className="active-progress-label">
                          <LoaderCircle className="spin" size={15} />
                          <span className="active-progress-message">{progress?.message || (busy?.action ? `${busy.action}…` : 'Processing…')}</span>
                        </div>
                        <div className="active-progress-right">
                          {activePercent !== undefined && <span className="active-progress-percent">{activePercent}%</span>}
                          {manager.cancelOperation && (
                            <button
                              type="button"
                              className="button button-quiet button-small cancel-progress-button"
                              title="Cancel the active operation"
                              disabled={cancelling}
                              onClick={() => void cancelActiveOperation()}
                            >
                              <X size={12} />{cancelling ? 'Cancelling…' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className={`progress-track ${activePercent === undefined ? 'indeterminate' : ''}`} role="progressbar" aria-label="Operation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={activePercent}>
                        <span style={activePercent === undefined ? undefined : { width: `${activePercent}%` }} />
                      </div>
                    </div>
                  )}
                  {recentUpdates.length > 0 && !busy && (
                    <section className="whats-new-banner" aria-label="Recent update notes">
                      <div className="whats-new-banner-copy">
                        <Sparkles size={15} aria-hidden="true" />
                        <span>
                          {recentUpdates.length === 1
                            ? `Updated ${recentUpdates[0].name} (${recentUpdates[0].fromVersion} → ${recentUpdates[0].toVersion})`
                            : `Updated ${recentUpdates.length} plugins`}
                        </span>
                      </div>
                      <div className="whats-new-banner-actions">
                        <button type="button" className="button button-secondary button-small" title="Open release notes for updated plugins" onClick={() => setShowWhatsNewModal(true)}>
                          What’s new
                        </button>
                        <button
                          type="button"
                          className="button button-quiet button-small"
                          title="Copy recent update notes as Markdown"
                          onClick={() => {
                            void navigator.clipboard.writeText(formatUpdatesAsMarkdown(recentUpdates))
                              .then(() => setNotice({ kind: 'success', message: 'Copied update notes as Markdown.' }))
                              .catch(() => setNotice({ kind: 'error', message: 'Could not copy notes to clipboard.' }));
                          }}
                        >
                          <Copy size={12} />Copy notes
                        </button>
                        <button type="button" className="icon-button" aria-label="Dismiss update summary" title="Dismiss this update summary" onClick={() => setRecentUpdates([])}>
                          <X size={14} />
                        </button>
                      </div>
                    </section>
                  )}
                  {orderedVisible.length === 0 && (
                    <div className="state-screen empty-state">
                      <span className="state-symbol">{view === 'updates' && !hasActiveFilter ? <CheckCheck size={31} strokeWidth={1.5} /> : <AudioLines size={31} strokeWidth={1.5} />}</span>
                      <h2>{hasActiveFilter ? 'No matching plugins' : EMPTY_TITLES[view]}</h2>
                      <p>{hasActiveFilter ? 'Try another search or choose a different filter.' : EMPTY_DESCRIPTIONS[view]}</p>
                      {hasActiveFilter && <button className="button button-secondary" title="Reset search, type, and category filters" onClick={() => { setQuery(''); setTypeFilter('all'); setCategory('All categories'); }}>Clear filters</button>}
                      {!hasActiveFilter && view === 'installed' && <button className="button button-secondary" title="Show all available plugins" onClick={() => navigate('library')}>Browse library</button>}
                    </div>
                  )}
                  {orderedVisible.length > 0 && (
                    <div className="library-layout">
                      <section className="plugin-list" aria-label="Plugin library">
                        <section className="global-formats-bar" aria-label="Global install formats">
                          <div className="global-formats-controls">
                            <span className="global-formats-label">Global formats</span>
                            <div className="global-format-options">
                              {platformFormatList.map(format => {
                                const formatLabel = platformProfile.formatShortLabels[format];
                                const isSelected = effectiveGlobalFormats.includes(format);
                                const globalTip = `Toggle ${formatLabel} for global installs`;
                                return (
                                  <label className={`format-chip ${isSelected ? 'checked' : ''}`} key={format} title={globalTip}>
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      disabled={Boolean(busy)}
                                      aria-label={`Global ${formatLabel}`}
                                      title={globalTip}
                                      onChange={() => toggleGlobalFormat(format)}
                                    />
                                    <span className="checkbox-mark">{isSelected && <Check size={10} strokeWidth={2.5} />}</span>
                                    <span>{formatLabel}</span>
                                  </label>
                                );
                              })}
                              {supportsDesktopShortcuts && (() => {
                                const globalShortcutTip = globalStandaloneSelected
                                  ? `Create ${platformProfile.shortcutPluralLabel} for ${platformProfile.formatShortLabels.Standalone} installs`
                                  : `Select ${platformProfile.formatShortLabels.Standalone} to enable global ${platformProfile.shortcutPluralLabel}`;
                                return (
                                  <label
                                    className={`format-chip shortcut-chip ${globalDesktopShortcuts && globalStandaloneSelected ? 'checked' : ''} ${globalStandaloneSelected ? '' : 'disabled-chip'}`}
                                    title={globalShortcutTip}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={globalDesktopShortcuts && globalStandaloneSelected}
                                      disabled={Boolean(busy) || !globalStandaloneSelected}
                                      aria-label={`Global ${platformProfile.shortcutPluralLabel.toLowerCase()}`}
                                      title={globalShortcutTip}
                                      onChange={toggleGlobalDesktopShortcuts}
                                    />
                                    <span className="checkbox-mark">{globalDesktopShortcuts && globalStandaloneSelected && <Check size={10} strokeWidth={2.5} />}</span>
                                    <span>{platformProfile.shortcutPluralLabel}</span>
                                  </label>
                                );
                              })()}
                            </div>
                          </div>
                          {(customOverrideCount > 0 || missingFormatPlugins.length > 0) && (
                            <div className="global-formats-actions">
                              {customOverrideCount > 0 && (
                                <button
                                  type="button"
                                  className="notes-toggle format-reset-button"
                                  title="Clear all group and plugin overrides and use global settings"
                                  disabled={Boolean(busy)}
                                  onClick={resetAllCustomOverrides}
                                >
                                  <RotateCcw size={11} />Reset custom ({customOverrideCount})
                                </button>
                              )}
                              {missingFormatPlugins.length > 0 && (
                                <button
                                  type="button"
                                  className="button button-secondary button-small"
                                  title="Install missing selected formats on installed plugins"
                                  disabled={Boolean(busy)}
                                  onClick={() => void installMissingFormats()}
                                >
                                  <Download size={12} />Install missing ({missingFormatPlugins.length})
                                </button>
                              )}
                            </div>
                          )}
                        </section>
                        <div className="list-heading">
                          <span>Plugin</span>
                          <span className="list-heading-right">
                            {updatesWithNotes.length > 0 && (
                              <button type="button" className="notes-toggle list-notes-toggle" title={allNotesExpanded ? 'Collapse all release notes' : 'Expand all release notes'} onClick={() => { const next = !allNotesExpanded; setExpandedNotes(prev => { const copy = { ...prev }; updatesWithNotes.forEach(item => { copy[item.id] = next; }); return copy; }); }}>
                                {allNotesExpanded ? 'Collapse all notes' : 'Expand all notes'}
                              </button>
                            )}
                            <span>Version</span>
                          </span>
                        </div>
                        {pluginGroups.map(group => {
                          const isCollapsed = !hasActiveFilter && Boolean(collapsedGroups[group.type]);
                          const standaloneName = platformProfile.formatShortLabels.Standalone;
                          const shortcutHint = group.standaloneInstalledCount > 0
                            ? `${group.standaloneInstalledCount} installed ${standaloneName} will update immediately`
                            : `Applies when ${standaloneName} builds are installed`;
                          const updateLabel = group.updateCount === 1 ? 'update' : 'updates';
                          const groupToggleTip = isCollapsed ? `Expand ${group.title} plugins` : `Collapse ${group.title} plugins`;
                          return (
                          <section className="plugin-group" key={group.type} aria-label={`${group.title} plugins`}>
                            <div className="plugin-group-header">
                              <h3 className="plugin-group-heading">
                                <button
                                  type="button"
                                  className="plugin-group-toggle"
                                  aria-expanded={!isCollapsed}
                                  aria-label={`Toggle ${group.title} plugins`}
                                  title={groupToggleTip}
                                  onClick={() => setCollapsedGroups(prev => ({ ...prev, [group.type]: !prev[group.type] }))}
                                >
                                  <ChevronDown size={14} className={isCollapsed ? 'group-chevron-collapsed' : ''} aria-hidden="true" />
                                  <span className="plugin-group-title">{group.title}</span>
                                  <span className="plugin-group-count">{group.total} {group.total === 1 ? 'plugin' : 'plugins'}</span>
                                  {group.updateCount > 0 && <span className="group-update-pill">{group.updateCount} {updateLabel}</span>}
                                </button>
                              </h3>
                              <div className="plugin-group-actions">
                                {group.formatToggles.map(toggle => {
                                  const formatName = platformProfile.formatShortLabels[toggle.format];
                                  return (
                                    <GroupTriToggle
                                      key={toggle.format}
                                      ariaLabel={`${group.title} ${formatName}`}
                                      label={formatName}
                                      title={`Toggle ${formatName} for all ${group.title} plugins`}
                                      checked={toggle.state === 'all'}
                                      indeterminate={toggle.state === 'some'}
                                      enabledCount={toggle.enabledCount}
                                      totalCount={group.allInGroupCount}
                                      disabled={Boolean(busy)}
                                      onToggle={() => toggleGroupFormat(group.type, toggle.format, toggle.state !== 'all')}
                                    />
                                  );
                                })}
                                {supportsDesktopShortcuts && (
                                  <GroupTriToggle
                                    ariaLabel={`${group.title} ${platformProfile.shortcutPluralLabel.toLowerCase()}`}
                                    label={platformProfile.shortcutPluralLabel}
                                    title={`Toggle ${platformProfile.shortcutPluralLabel} for all ${group.title} plugins (${shortcutHint})`}
                                    checked={group.shortcutState === 'all'}
                                    indeterminate={group.shortcutState === 'some'}
                                    enabledCount={group.shortcutEnabledCount}
                                    totalCount={group.allInGroupCount}
                                    disabled={Boolean(busy)}
                                    onToggle={() => toggleGroupDesktopShortcuts(group.type, group.shortcutState !== 'all')}
                                  />
                                )}
                                {group.updateCount > 0 && (
                                  <button
                                    type="button"
                                    className="button button-secondary button-small group-action-button"
                                    disabled={Boolean(busy)}
                                    aria-label={`Update ${group.title} plugins`}
                                    title={`Update all ${group.title} plugins with newer releases`}
                                    onClick={() => void updateGroup(group.type, group.title)}
                                  >
                                    <RefreshCw size={12} />Update {group.title} ({group.updateCount})
                                  </button>
                                )}
                                {view === 'library' && group.installableCount > 0 && group.updateCount === 0 && (
                                  <button
                                    type="button"
                                    className="button button-quiet button-small group-action-button"
                                    disabled={Boolean(busy)}
                                    aria-label={`Install ${group.title} plugins`}
                                    title={`Install all uninstalled ${group.title} plugins`}
                                    onClick={() => void installGroup(group.type, group.title)}
                                  >
                                    <Download size={12} />Install {group.title} ({group.installableCount})
                                  </button>
                                )}
                              </div>
                            </div>
                            {!isCollapsed && group.showInstalled && (
                              <div className="plugin-subgroup" data-subgroup={`${group.type}-installed`}>
                                <div className="plugin-subgroup-header">
                                  <span className="plugin-subgroup-title">Installed</span>
                                  <span className="plugin-subgroup-meta">{group.installedSizeLabel && <span>{group.installedSizeLabel} · </span>}<span>{group.installed.length}</span></span>
                                </div>
                                {group.installed.length === 0 && <p className="plugin-subgroup-empty">None installed</p>}
                                {group.installed.map(plugin => (
                                  <PluginRow
                                    key={plugin.id}
                                    plugin={plugin}
                                    platform={state.platform}
                                    settings={state.settings}
                                    selected={plugin.id === selected?.id}
                                    busy={busy}
                                    progress={progress}
                                    showUpdateNotes={showRowNotes}
                                    notesOpen={Boolean(expandedNotes[plugin.id])}
                                    onToggleNotes={() => setExpandedNotes(prev => ({ ...prev, [plugin.id]: !prev[plugin.id] }))}
                                    onToggleFormat={format => togglePluginFormat(plugin, format)}
                                    onToggleDesktopShortcut={nextValue => togglePluginDesktopShortcut(plugin.id, nextValue)}
                                    onResetOverrides={() => resetPluginOverrides(plugin.id)}
                                    onLaunchStandalone={manager.launchStandalone ? launchStandalone : undefined}
                                    onNavigateList={delta => {
                                      const idx = rowIndexById.get(plugin.id) ?? 0;
                                      const boundedIdx = delta === Number.POSITIVE_INFINITY ? orderedVisible.length - 1 : idx + delta;
                                      const nextIdx = delta === Number.NEGATIVE_INFINITY ? 0 : boundedIdx;
                                      const target = orderedVisible[nextIdx];
                                      if (target) {
                                        setSelectedId(target.id);
                                        const rows = document.querySelectorAll<HTMLButtonElement>('.plugin-list .plugin-row-select');
                                        rows[nextIdx]?.focus();
                                      }
                                    }}
                                    onSelect={() => setSelectedId(plugin.id)}
                                  />
                                ))}
                              </div>
                            )}
                            {!isCollapsed && group.showNotInstalled && (
                              <div className="plugin-subgroup" data-subgroup={`${group.type}-not-installed`}>
                                <div className="plugin-subgroup-header">
                                  <span className="plugin-subgroup-title">Not Installed</span>
                                  <span className="plugin-subgroup-meta">{group.notInstalledSizeLabel && <span>{group.notInstalledSizeLabel} · </span>}<span>{group.notInstalled.length}</span></span>
                                </div>
                                {group.notInstalled.length === 0 && <p className="plugin-subgroup-empty">All installed</p>}
                                {group.notInstalled.map(plugin => (
                                  <PluginRow
                                    key={plugin.id}
                                    plugin={plugin}
                                    platform={state.platform}
                                    settings={state.settings}
                                    selected={plugin.id === selected?.id}
                                    busy={busy}
                                    progress={progress}
                                    showUpdateNotes={showRowNotes}
                                    notesOpen={Boolean(expandedNotes[plugin.id])}
                                    onToggleNotes={() => setExpandedNotes(prev => ({ ...prev, [plugin.id]: !prev[plugin.id] }))}
                                    onToggleFormat={format => togglePluginFormat(plugin, format)}
                                    onToggleDesktopShortcut={nextValue => togglePluginDesktopShortcut(plugin.id, nextValue)}
                                    onResetOverrides={() => resetPluginOverrides(plugin.id)}
                                    onNavigateList={delta => {
                                      const idx = rowIndexById.get(plugin.id) ?? 0;
                                      const boundedIdx = delta === Number.POSITIVE_INFINITY ? orderedVisible.length - 1 : idx + delta;
                                      const nextIdx = delta === Number.NEGATIVE_INFINITY ? 0 : boundedIdx;
                                      const target = orderedVisible[nextIdx];
                                      if (target) {
                                        setSelectedId(target.id);
                                        const rows = document.querySelectorAll<HTMLButtonElement>('.plugin-list .plugin-row-select');
                                        rows[nextIdx]?.focus();
                                      }
                                    }}
                                    onSelect={() => setSelectedId(plugin.id)}
                                  />
                                ))}
                              </div>
                            )}
                          </section>
                          );
                        })}
                        <p className="library-footnote">{platformProfile.libraryFootnote}</p>
                      </section>
                      {selected && (
                        <PluginDetail
                          key={selected.id}
                          plugin={selected}
                          formats={resolveDesiredFormats(selected, state.settings)}
                          state={state}
                          busy={busy}
                          cancelling={cancelling}
                          progress={progress}
                          openExternal={openExternal}
                          onOpenFolder={manager.openFolder ? openFolder : undefined}
                          onLaunchStandalone={manager.launchStandalone ? launchSelectedStandalone : undefined}
                          onInstallLocalFile={manager.installLocalFile ? installSelectedLocalArchive : undefined}
                          onCancel={manager.cancelOperation ? cancelActiveOperation : undefined}
                          onNotice={setNotice}
                          install={(tag, formats, options) => operate(selected.id, 'Installing', () => manager.install({ id: selected.id, tag, formats, ...options }), `${selected.name} installed.`)}
                          uninstall={(formats, options) => operate(selected.id, 'Removing', () => manager.uninstall({ id: selected.id, formats, ...options }), `${selected.name} removed.`)}
                          move={(formats, options) => operate(selected.id, 'Moving', () => manager.move ? manager.move({ id: selected.id, formats, ...options }) : manager.install({ id: selected.id, tag: selected.releases[0]?.tag ?? '', formats, ...options }), `${selected.name} moved.`)}
                        />
                      )}
                    </div>
                  )}
                </>}
            </>}
    </main>
    {confirmUninstallAll && <ConfirmDialog title="Uninstall all plugins?" description={`This removes all ${installedCount} installed plugin${installedCount === 1 ? '' : 's'} from your computer.`} cancelLabel="Keep plugins" actionLabel="Uninstall all" danger={true} busy={Boolean(busy)} onCancel={() => setConfirmUninstallAll(false)} onConfirm={async () => { await uninstallAll(); setConfirmUninstallAll(false); }} />}
    {showWhatsNewModal && recentUpdates.length > 0 && state && (
      <WhatsNewDialog
        entries={recentUpdates}
        showAfterUpdates={state.settings.showNotesAfterUpdate !== false}
        onToggleShowAfterUpdates={next => saveFormatPatch({ showNotesAfterUpdate: next })}
        onCopy={() => {
          void navigator.clipboard.writeText(formatUpdatesAsMarkdown(recentUpdates))
            .then(() => setNotice({ kind: 'success', message: 'Copied update notes as Markdown.' }))
            .catch(() => setNotice({ kind: 'error', message: 'Could not copy notes to clipboard.' }));
        }}
        onClose={() => setShowWhatsNewModal(false)}
      />
    )}
    {showUpdateModal && state?.appUpdate?.available && (
      <UpdateModal
        update={state.appUpdate}
        busy={busy}
        progress={progress}
        openExternal={openExternal}
        onClose={() => setShowUpdateModal(false)}
        onInstall={installManagerUpdate}
      />
    )}
    {notice && <div className={`toast toast-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.kind === 'error' ? <CircleAlert size={18} /> : <CircleCheck size={18} />}<span>{notice.message}</span><button className="icon-button" aria-label="Dismiss notification" title="Dismiss this notification" onClick={() => setNotice(null)}><X size={16} /></button></div>}
  </div>;
}

function GroupTriToggle({ ariaLabel, label, title, checked, indeterminate, enabledCount, totalCount, disabled, onToggle }: {
  ariaLabel: string; label: string; title: string; checked: boolean; indeterminate: boolean; enabledCount: number; totalCount: number; disabled: boolean; onToggle: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate && !checked;
  }, [indeterminate, checked]);
  const countLabel = checked || indeterminate ? ` (${enabledCount}/${totalCount})` : '';
  const checkedClass = checked ? 'checked' : '';
  const indeterminateClass = indeterminate ? 'indeterminate' : '';
  const chipClass = `format-chip shortcut-chip group-shortcut-chip ${checkedClass} ${indeterminateClass}`;
  return (
    <label className={chipClass} title={title}>
      <input
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        title={title}
        onChange={onToggle}
      />
      <span className="checkbox-mark">
        {checked && <Check size={10} strokeWidth={2.5} />}
        {!checked && indeterminate && <Minus size={10} strokeWidth={2.5} />}
      </span>
      <span>{label}{countLabel}</span>
    </label>
  );
}

function PluginRow({ plugin, platform, settings, selected, busy, progress, showUpdateNotes = false, notesOpen = false, onToggleNotes, onToggleFormat, onToggleDesktopShortcut, onResetOverrides, onLaunchStandalone, onNavigateList, onSelect }: {
  plugin: Plugin; platform: string; settings: Settings; selected: boolean; busy: Busy; progress: Progress | null;
  showUpdateNotes?: boolean; notesOpen?: boolean;
  onToggleNotes?: () => void; onToggleFormat: (format: PluginFormat) => void;
  onToggleDesktopShortcut: (nextValue: boolean) => void; onResetOverrides: () => void;
  onLaunchStandalone?: (plugin: Plugin) => Promise<void>;
  onNavigateList?: (delta: number) => void; onSelect: () => void;
}) {
  const platformProfile = PLATFORM_UI[platform] ?? PLATFORM_UI.linux;
  const visibleFormats = plugin.formats.filter(format => platformProfile.formats.includes(format));
  const activeFormats = resolveDesiredFormats(plugin, settings).filter(format => visibleFormats.includes(format));
  const savedFormatsOverride = (settings.pluginFormats?.[plugin.id] ?? []).filter(format => visibleFormats.includes(format));
  const shortcutOverride = settings.pluginDesktopShortcuts?.[plugin.id];
  const supportsDesktopShortcuts = platformProfile.supportsDesktopShortcuts;
  const resolvedType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
  const groupFormatOverride = (settings.groupFormats?.[resolvedType] ?? []).filter(format => visibleFormats.includes(format));
  const groupShortcutOverride = supportsDesktopShortcuts ? settings.groupDesktopShortcuts?.[resolvedType] : undefined;
  const hasCustomOverride = savedFormatsOverride.length > 0 || (supportsDesktopShortcuts && typeof shortcutOverride === 'boolean');
  const hasGroupOverride = !hasCustomOverride && (groupFormatOverride.length > 0 || typeof groupShortcutOverride === 'boolean');
  const desktopShortcut = resolvePluginDesktopShortcut(plugin, settings);
  const update = hasUpdate(plugin);
  const installed = plugin.installed.length > 0;
  const latestRelease = latestAvailableRelease(plugin);
  const release = latestRelease ?? plugin.releases[0];
  const notesRelease = release;
  const noteTargets = releaseNoteTargets({
    releases: plugin.releases,
    installedVersions: plugin.installed.map(item => item.version),
    selectedTag: notesRelease?.tag,
  }).filter(target => hasReleaseNotesContent(target.notes));
  const summaryNotes = notesRelease && hasReleaseNotesContent(notesRelease.notes)
    ? notesRelease.notes
    : (noteTargets[0]?.notes ?? '');
  const rawSummary = showUpdateNotes ? summarizeReleaseNotes(summaryNotes) : '';
  const summaryTag = notesRelease && hasReleaseNotesContent(notesRelease.notes) ? notesRelease.tag : noteTargets[0]?.tag;
  const updateSummary = rawSummary || (showUpdateNotes && summaryNotes ? `Version ${formatVersion(summaryTag || '')} release notes` : '');
  const hasNotes = Boolean(showUpdateNotes && noteTargets.length);
  const installedVersions = showUpdateNotes && update && latestRelease
    ? [...new Set(plugin.installed.filter(item => needsUpdate(item, latestRelease)).map(item => item.version).filter(Boolean).map(value => formatVersion(value!)))]
    : [];
  const versionText = showUpdateNotes && update && latestRelease
    ? (installedVersions.length === 1 ? `${installedVersions[0]} → ${formatVersion(latestRelease.tag)}` : `→ ${formatVersion(latestRelease.tag)}`)
    : (release ? formatVersion(release.tag) : '—');
  const isWorking = busy?.id === plugin.id || (busy?.id === 'all' && progress?.id === plugin.id);
  const workingAction = busy?.id === plugin.id
    ? (busy.action === 'Installing' && update ? 'Updating…' : `${busy.action}…`)
    : (progress?.phase === 'updating' ? 'Updating…' : progress?.phase === 'managing' ? 'Managing…' : 'Installing…');
  const notesId = `row-notes-${plugin.id}`;
  const cpuTier = plugin.cpuGrade ? (CPU_TIER_BY_GRADE[plugin.cpuGrade] ?? 'mid') : 'mid';
  const cpuPercentLabel = formatCpuPercent(plugin.cpuPercent);
  const cpuTitleSuffix = cpuPercentLabel ? ` · ${cpuPercentLabel}` : '';
  const sizeLabel = formatBytes(resolveInstallBytes(plugin, release, activeFormats));
  const standaloneLabel = platformProfile.formatShortLabels.Standalone;
  const standaloneSelected = activeFormats.includes('Standalone');
  const installedByFormat = new Map(plugin.installed.map(item => [item.format, item]));
  const standaloneInstalled = Boolean(installedByFormat.get('Standalone'));
  const shortcutEnabled = standaloneSelected || standaloneInstalled;
  const shortcutChecked = shortcutEnabled && desktopShortcut;
  const shortcutTitle = shortcutEnabled
    ? `Create ${platformProfile.shortcutLabel} for ${plugin.name}${platformProfile.launchTargetSuffix}`
    : `Select ${standaloneLabel} to create a ${platformProfile.shortcutLabel}`;
  const inheritedScopeLabel = hasGroupOverride ? 'Group' : 'Global';
  const scopeLabel = hasCustomOverride ? 'Custom' : inheritedScopeLabel;
  const inheritedScopeBadge = hasGroupOverride ? 'badge-group' : 'badge-default';
  const scopeBadgeClass = hasCustomOverride ? 'badge-custom' : inheritedScopeBadge;
  const availableStatusText = isAvailable(release) ? 'Available' : 'Source available';
  const fallbackStatusText = plugin.error && !release ? 'Release unavailable' : availableStatusText;
  const requiresRom = /^Requires user-supplied/i.test(plugin.notice ?? '');
  return <>
  <div className={`plugin-row ${selected ? 'selected' : ''}`} data-plugin-id={plugin.id}>
    <button
      type="button"
      className="plugin-row-select"
      title={`Select ${plugin.name} to view details`}
      onClick={onSelect}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); onNavigateList?.(1); return; }
        if (event.key === 'ArrowUp') { event.preventDefault(); onNavigateList?.(-1); return; }
        if (event.key === 'Home') { event.preventDefault(); onNavigateList?.(Number.NEGATIVE_INFINITY); return; }
        if (event.key === 'End') { event.preventDefault(); onNavigateList?.(Number.POSITIVE_INFINITY); }
      }}
      aria-pressed={selected}
    >
      <PluginGlyph id={plugin.id} />
      <span className="plugin-row-copy"><span className="plugin-name">{plugin.name}</span><span className="plugin-meta-row"><span className="plugin-category">{plugin.category}</span><span className="plugin-type-pill">{PLUGIN_TYPE_LABELS[resolvedType]}</span>{plugin.cpuGrade !== undefined && <span className={`cpu-badge cpu-${cpuTier}`} title={`Usage CPU load: ${plugin.cpuGrade} of 10 (${CPU_TIER_LABELS[cpuTier]}${cpuTitleSuffix})`}>CPU {plugin.cpuGrade}/10</span>}{sizeLabel && <span className="plugin-size">{sizeLabel}</span>}{requiresRom && <span className="rom-badge" title={plugin.notice}>ROM required</span>}</span>{updateSummary && <span className="plugin-update-summary">{updateSummary}</span>}</span>
      <span className="plugin-row-status"><span className="plugin-version">{versionText}</span><span className={`status-label ${update ? 'status-update' : installed ? 'status-installed' : ''}`}>{isWorking ? <><LoaderCircle size={11} className="spin" />{workingAction}</> : update ? <><span className="status-dot" />Update available</> : installed ? <><Check size={12} />Installed</> : fallbackStatusText}</span></span>
      <ChevronRight className="row-chevron" size={14} />
    </button>
    <div className="plugin-row-formats" aria-label={`${plugin.name} install formats`}>
      {visibleFormats.map(format => {
        const formatLabel = platformProfile.formatShortLabels[format];
        const isSelected = activeFormats.includes(format);
        const installedItem = installedByFormat.get(format);
        const installedVersion = formatVersion(installedItem?.version ?? '');
        const versionSegment = installedVersion ? `v${installedVersion} ` : '';
        const formatTip = installedItem ? `${formatLabel} ${versionSegment}installed` : `Toggle ${formatLabel} for ${plugin.name}`;
        return (
          <label className={`format-chip ${isSelected ? 'checked' : ''} ${installedItem ? 'installed-chip' : ''}`} key={format} title={formatTip}>
            <input
              type="checkbox"
              checked={isSelected}
              disabled={Boolean(busy)}
              aria-label={`${plugin.name} ${formatLabel}`}
              title={formatTip}
              onChange={() => onToggleFormat(format)}
            />
            <span className="checkbox-mark">{isSelected && <Check size={10} strokeWidth={2.5} />}</span>
            <span>{formatLabel}</span>
            {installedItem && <span className="format-installed-dot" aria-hidden="true" />}
          </label>
        );
      })}
      {supportsDesktopShortcuts && (() => {
        const checkedRowClass = shortcutChecked ? 'checked' : '';
        const disabledRowClass = shortcutEnabled ? '' : 'disabled-chip';
        return (
          <label className={`format-chip shortcut-chip ${checkedRowClass} ${disabledRowClass}`} title={shortcutTitle}>
            <input
              type="checkbox"
              checked={shortcutChecked}
              disabled={Boolean(busy) || !shortcutEnabled}
              aria-label={`${plugin.name} ${platformProfile.shortcutLabel.toLowerCase()}`}
              title={shortcutTitle}
              onChange={() => onToggleDesktopShortcut(!desktopShortcut)}
            />
            <span className="checkbox-mark">{shortcutChecked && <Check size={10} strokeWidth={2.5} />}</span>
            <span>{platformProfile.shortcutLabel}</span>
          </label>
        );
      })()}
      {standaloneInstalled && onLaunchStandalone && (
        <button
          type="button"
          className="notes-toggle row-launch-button"
          disabled={Boolean(busy)}
          aria-label={`Launch ${plugin.name} standalone`}
          title={`${platformProfile.launchButtonLabel} ${plugin.name}${platformProfile.launchTargetSuffix}`}
          onClick={() => void onLaunchStandalone(plugin)}
        >
          <Play size={11} />{platformProfile.launchButtonLabel}
        </button>
      )}
      <span className="plugin-row-format-scope">
        <span className={`path-badge ${scopeBadgeClass}`}>
          {scopeLabel}
        </span>
        {hasCustomOverride && (
          <button
            type="button"
            className="notes-toggle format-reset-button"
            disabled={Boolean(busy)}
            aria-label={`Use global settings for ${plugin.name}`}
            title={`Clear custom overrides for ${plugin.name} and use global settings`}
            onClick={onResetOverrides}
          >
            Use global
          </button>
        )}
      </span>
    </div>
  </div>
  {hasNotes && notesRelease && <div className="plugin-row-notes">
    <button type="button" className="notes-toggle" aria-expanded={notesOpen} aria-controls={notesId} title={notesOpen ? `Hide full release notes for ${plugin.name}` : `Show full release notes for ${plugin.name}`} onClick={onToggleNotes}>
      <ChevronDown size={13} className={notesOpen ? 'notes-toggle-open' : ''} aria-hidden="true" />
      <span>{notesOpen ? 'Hide full notes' : 'Show full notes'}</span>
    </button>
    {notesOpen && <div id={notesId} className="plugin-row-notes-body" role="region" aria-label={`Full release notes for ${plugin.name} ${formatVersion(notesRelease?.tag || noteTargets[0]?.tag || '')}`}>
      {noteTargets.map(target => (
        <div key={`${target.role}-${target.tag}`}>
          {noteTargets.length > 1 && <p className="row-notes-kicker">{target.role === 'installed' ? `Installed v${formatVersion(target.tag)}` : `v${formatVersion(target.tag)}`}</p>}
          <ReleaseNotesBody notes={target.notes} />
        </div>
      ))}
    </div>}
  </div>}
  </>;
}

function PluginDetail({ plugin, formats, state, busy, cancelling = false, progress, openExternal, onOpenFolder, onLaunchStandalone, onInstallLocalFile, onCancel, onNotice, install, uninstall, move }: {
  plugin: Plugin; formats: PluginFormat[]; state: ManagerState; busy: Busy; cancelling?: boolean; progress: Progress | null;
  openExternal: (url: string) => Promise<void>;
  onOpenFolder?: (folder: string) => Promise<void>;
  onLaunchStandalone?: () => Promise<void>;
  onInstallLocalFile?: () => Promise<void>;
  onCancel?: () => Promise<void>;
  onNotice?: (notice: Notice) => void;
  install: (tag: string, formats: PluginFormat[], options?: { overwrite?: boolean }) => Promise<boolean>;
  uninstall: (formats: PluginFormat[], options?: { unmanaged?: boolean }) => Promise<boolean>;
  move?: (formats: PluginFormat[], options?: { overwrite?: boolean }) => Promise<boolean>;
}) {
  const latestPreferredTag = (latestAvailableRelease(plugin) ?? plugin.releases[0])?.tag ?? '';
  const [tag, setTag] = useState(latestPreferredTag);
  const [removeTargets, setRemoveTargets] = useState<PluginFormat[] | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [showScreenshotModal, setShowScreenshotModal] = useState(false);
  const bundledScreenshot = bundledScreenshotSrc(plugin.id);
  const [shotSrc, setShotSrc] = useState(plugin.screenshotUrl || bundledScreenshot);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setShotSrc(plugin.screenshotUrl || bundledScreenshot);
    setImageFailed(false);
  }, [plugin.screenshotUrl, bundledScreenshot]);
  const prevPreferredRef = useRef(latestPreferredTag);
  useEffect(() => {
    if (prevPreferredRef.current !== latestPreferredTag) {
      prevPreferredRef.current = latestPreferredTag;
      setTag(latestPreferredTag);
    } else if (tag && !plugin.releases.some(item => item.tag === tag)) {
      setTag(latestPreferredTag);
    }
  }, [latestPreferredTag, plugin.releases, tag]);
  const updateRelease = latestAvailableRelease(plugin);
  const pluginHasUpdate = hasUpdate(plugin);
  const release = plugin.releases.find(item => item.tag === tag) ?? plugin.releases[0];
  const noteTargets = releaseNoteTargets({
    releases: plugin.releases,
    installedVersions: plugin.installed.map(item => item.version),
    selectedTag: release?.tag,
  });

  const managed = plugin.installed.filter(item => item.managed);
  const unmanaged = plugin.installed.filter(item => !item.managed);

  const currentFolderManaged = managed.filter(item => !item.locationMismatch);
  const oldFolderManaged = managed.filter(item => Boolean(item.locationMismatch));

  const hasUnmanaged = formats.some(format => unmanaged.some(item => item.format === format));
  const hasOldLocation = formats.some(format => oldFolderManaged.some(item => item.format === format));
  const sameVersion = formats.length > 0 && formats.every(format =>
    currentFolderManaged.some(item => item.format === format && formatVersion(item.version || '') === formatVersion(release?.tag ?? ''))
  );

  const available = isAvailable(release);
  const working = busy?.id === plugin.id || (busy?.id === 'all' && progress?.id === plugin.id);
  const percent = progress?.id === plugin.id && typeof progress.percent === 'number' ? Math.min(100, Math.max(0, progress.percent)) : undefined;

  const action = hasUnmanaged
    ? (hasUpdate(plugin) && release?.tag === latestAvailableRelease(plugin)?.tag ? 'Update plugin' : 'Replace with managed copy')
    : managed.length && release?.tag === latestAvailableRelease(plugin)?.tag && hasUpdate(plugin)
      ? 'Update plugin'
      : hasOldLocation
        ? 'Move to new folder'
        : sameVersion
          ? 'Installed'
          : managed.length
            ? 'Install version'
            : 'Install plugin';

  const handleInstallClick = () => {
    if (!release) return;
    if (hasOldLocation && move) {
      void move(formats);
      return;
    }
    if (hasUnmanaged) {
      setConfirmReplace(true);
      return;
    }
    void install(release.tag, formats);
  };

  const compatibleAssets = release?.assets.filter(item => item.compatible) ?? [];
  const seenAssetUrls = new Set<string>();
  let releaseBytes = 0;
  for (const asset of compatibleAssets) {
    if (asset.size > 0 && !seenAssetUrls.has(asset.url)) {
      seenAssetUrls.add(asset.url);
      releaseBytes += asset.size;
    }
  }
  const releaseSizeLabel = formatBytes(releaseBytes);
  const releaseDateLabel = release?.publishedAt ? new Date(release.publishedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const releaseMeta = [release?.prerelease ? 'Pre-release' : '', releaseDateLabel, releaseSizeLabel].filter(Boolean).join(' · ');
  const resolvedType: PluginType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
  const cpuTier = plugin.cpuGrade ? (CPU_TIER_BY_GRADE[plugin.cpuGrade] ?? 'mid') : 'mid';
  const cpuPercentLabel = formatCpuPercent(plugin.cpuPercent);
  const cpuBadgeDetail = cpuPercentLabel || CPU_TIER_LABELS[cpuTier];
  const cpuTitleSuffix = cpuPercentLabel ? ` · ${cpuPercentLabel}` : '';
  const platformProfile = PLATFORM_UI[state.platform] ?? PLATFORM_UI.linux;
  const detailPlatformFormats = plugin.formats.filter(format => platformProfile.formats.includes(format));
  const detailFormatsText = detailPlatformFormats.map(format => platformProfile.formatShortLabels[format]).join(', ');
  const selectedFormatsText = formats.map(format => platformProfile.formatShortLabels[format]).join(' + ');
  const installSizeLabel = formatBytes(resolveInstallBytes(plugin, release, formats));
  const standaloneInstall = plugin.installed.find(item => item.format === 'Standalone');

  return <aside className="plugin-detail" aria-label={`${plugin.name} details`}>
    <div className="plugin-detail-header">
      <div className="detail-heading"><PluginGlyph id={plugin.id} large /><div className="detail-heading-meta"><span className="detail-category">{PLUGIN_TYPE_LABELS[resolvedType]} · {plugin.category}</span>{installSizeLabel && <span className="detail-install-size">{installSizeLabel} install</span>}</div></div>
      <h2>{plugin.name}</h2>
      <p className="plugin-description">{plugin.description}</p>
    </div>
    <div className="plugin-detail-body">
    {plugin.notice && (
      <p className="plugin-notice">
        <span>{plugin.notice}</span>
        {/\bROM\b/i.test(plugin.notice) && (
          <button
            type="button"
            className="notes-toggle rom-guide-link"
            title={`Open ROM setup guide for ${plugin.name} on GitHub`}
            onClick={() => void openExternal(`${plugin.url}#readme`)}
          >
            ROM setup guide<ArrowUpRight size={11} />
          </button>
        )}
      </p>
    )}
    {shotSrc && !imageFailed && (
      <div className="plugin-screenshot-card">
        <button
          type="button"
          className="plugin-screenshot-button"
          title={`Open full-size screenshot of ${plugin.name}`}
          onClick={() => setShowScreenshotModal(true)}
          aria-label={`Enlarge ${plugin.name} screenshot`}
        >
          <img
            className="plugin-screenshot"
            src={shotSrc}
            alt={`${plugin.name} interface preview`}
            onError={() => {
              if (shotSrc !== bundledScreenshot) {
                setShotSrc(bundledScreenshot);
                return;
              }
              setImageFailed(true);
            }}
          />
          <span className="screenshot-zoom-hint" aria-hidden="true"><Maximize2 size={12} />Preview</span>
        </button>
      </div>
    )}
    <div className="detail-specs" aria-label="Plugin specifications">
      <div className="detail-spec-item">
        <span className="detail-spec-label">Type</span>
        <span className="detail-spec-value">{PLUGIN_TYPE_LABELS[resolvedType]}</span>
      </div>
      {detailFormatsText && (
        <div className="detail-spec-item">
          <span className="detail-spec-label">{platformProfile.name} formats</span>
          <span className="detail-spec-value">{detailFormatsText}</span>
        </div>
      )}
      {plugin.cpuGrade !== undefined && (
        <div className="detail-spec-item">
          <span className="detail-spec-label"><Cpu size={11} />CPU load</span>
          <span className="detail-spec-value detail-cpu-value">
            <span className={`cpu-badge cpu-${cpuTier}`} title={`Usage CPU load: ${plugin.cpuGrade} of 10 (${CPU_TIER_LABELS[cpuTier]}${cpuTitleSuffix})`}>{plugin.cpuGrade}/10 · {cpuBadgeDetail}</span>
            <span className={`cpu-meter cpu-${cpuTier}`} aria-hidden="true">
              {CPU_SEGMENTS.map(seg => <i key={seg} className={seg <= plugin.cpuGrade! ? 'filled' : ''} />)}
            </span>
          </span>
        </div>
      )}
      {installSizeLabel && (
        <div className="detail-spec-item">
          <span className="detail-spec-label">Install size</span>
          <span className="detail-spec-value">{installSizeLabel}</span>
        </div>
      )}
    </div>
    <div className="detail-divider" />
    {plugin.error && <p className="inline-error"><CircleAlert size={15} />{plugin.error}</p>}
    {noteTargets.map(target => {
      const version = formatVersion(target.tag);
      const isWhatsNew = target.role === 'latest' && pluginHasUpdate && Boolean(updateRelease) && formatVersion(updateRelease!.tag) === version;
      const title = target.role === 'installed'
        ? `Installed v${version}`
        : isWhatsNew
          ? `What’s new in v${version}`
          : `Release notes for v${version}`;
      const label = target.role === 'installed'
        ? `Installed release notes for version ${version}`
        : `Release notes for version ${version}`;
      return (
        <section key={`${target.role}-${target.tag}`} className="plugin-update-notes" aria-label={label}>
          <div className="plugin-update-notes-header">
            {isWhatsNew && <span className="status-dot" aria-hidden="true" />}
            <span>{title}</span>
            {hasReleaseNotesContent(target.notes) && (
              <button
                type="button"
                className="icon-button notes-copy-button"
                aria-label={`Copy release notes for ${plugin.name} ${version}`}
                title="Copy release notes"
                onClick={() => {
                  void navigator.clipboard.writeText(target.notes)
                    .then(() => onNotice?.({ kind: 'success', message: 'Copied release notes to clipboard.' }))
                    .catch(() => onNotice?.({ kind: 'error', message: 'Could not copy release notes.' }));
                }}
              >
                <Copy size={12} />
              </button>
            )}
          </div>
          <ReleaseNotesBody notes={target.notes} />
        </section>
      );
    })}
    <div className="version-label"><label htmlFor={`release-${plugin.id}`}>Release</label>{releaseMeta && <span>{releaseMeta}</span>}</div>
    <div className="release-select"><select id={`release-${plugin.id}`} title={`Select release version for ${plugin.name}`} value={release?.tag ?? ''} onChange={event => setTag(event.target.value)} disabled={!plugin.releases.length || Boolean(busy)}>{plugin.releases.length ? plugin.releases.map((item, index) => <option key={item.tag} value={item.tag}>Version {formatVersion(item.tag)}{item.prerelease ? ' (pre-release)' : index === 0 ? ' (latest)' : ''}</option>) : <option value="">No releases yet</option>}</select><ChevronDown size={15} /></div>
    {available ? (
      <div className="install-actions">
        <button className="button button-primary install-button" title={selectedFormatsText ? `${action} (${selectedFormatsText})` : action} disabled={Boolean(busy) || formats.length === 0 || sameVersion} onClick={handleInstallClick}>
          {working ? <LoaderCircle size={16} className="spin" /> : sameVersion ? <Check size={16} /> : <Download size={16} />}
          {working ? busy?.action === 'Removing' ? 'Removing…' : busy?.action === 'Moving' ? 'Moving…' : (busy?.action === 'Updating' || action === 'Update plugin') ? 'Updating…' : 'Installing…' : action}
        </button>
        {sameVersion && (
          <button
            className="button button-secondary reinstall-button"
            disabled={Boolean(busy) || formats.length === 0}
            onClick={() => release && void install(release.tag, formats, { overwrite: true })}
            title="Reinstall this version"
          >
            <RefreshCw size={14} />Reinstall
          </button>
        )}
        {standaloneInstall && onLaunchStandalone && (
          <button
            type="button"
            className="button button-secondary launch-button"
            disabled={Boolean(busy)}
            aria-label={`Launch ${plugin.name}`}
            title={`${platformProfile.launchButtonLabel} ${plugin.name}${platformProfile.launchTargetSuffix}`}
            onClick={() => void onLaunchStandalone()}
          >
            <Play size={14} />{platformProfile.launchButtonLabel}
          </button>
        )}
      </div>
    ) : (
      <div className="source-availability">
        <p>{release ? `No ${platformName(state.platform)} download for this release.` : 'A packaged release is not available yet.'}</p>
        <button className="button button-secondary" title={`Open ${plugin.name} releases on GitHub`} onClick={() => void openExternal(`${plugin.url}/releases`)}>View releases<ArrowUpRight size={14} /></button>
      </div>
    )}
    {working && (() => {
      const fallbackText = busy?.action ? `${busy.action}…` : 'Preparing…';
      const progressText = progress?.id === plugin.id && progress?.message ? progress.message : fallbackText;
      return (
        <div className="install-progress" role="status">
          <div className={`progress-track ${percent === undefined ? 'indeterminate' : ''}`} role="progressbar" aria-label="Installation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <span style={percent === undefined ? undefined : { width: `${percent}%` }} />
          </div>
          <div className="install-progress-row">
            <p>{progressText}</p>
            {onCancel && (
              <button
                type="button"
                className="button button-quiet button-small cancel-progress-button"
                title="Cancel the active operation"
                disabled={cancelling}
                onClick={() => void onCancel()}
              >
                <X size={12} />{cancelling ? 'Cancelling…' : 'Cancel'}
              </button>
            )}
          </div>
        </div>
      );
    })()}
    {hasOldLocation && <p className="unmanaged-note"><CircleAlert size={14} /><span>Installed in a previous folder. Click "{action}" to move it to your current folder.</span></p>}
    {unmanaged.length > 0 && <p className="unmanaged-note"><CircleAlert size={14} /><span>{unmanaged.map(item => platformProfile.formatShortLabels[item.format]).join(', ')} found outside this manager. You can replace it with a managed copy or remove it.</span></p>}
    {plugin.installed.length > 0 && (
      <div className="installed-details">
        <div className="installed-details-heading">
          <Check size={13} />
          <span>On this computer</span>
          {onOpenFolder && (
            <button className="icon-button open-folder-button" onClick={() => void onOpenFolder(plugin.installed[0].path)} disabled={Boolean(busy)} aria-label={`Open ${plugin.name} folder`} title={platformProfile.revealFolderLabel}>
              <FolderOpen size={14} />
            </button>
          )}
          <button className="icon-button remove-button" onClick={() => setRemoveTargets(plugin.installed.map(item => item.format))} disabled={Boolean(busy)} aria-label={`Remove ${plugin.name}`} title="Remove plugin">
            <Trash2 size={14} />
          </button>
        </div>
        {plugin.installed.map(item => {
          const itemSizeLabel = formatBytes(item.size ?? 0);
          const installedLabel = platformProfile.formatShortLabels[item.format];
          const mismatchSuffix = item.locationMismatch ? ' (previous folder)' : '';
          const statusSuffix = !item.managed ? ' (outside manager)' : mismatchSuffix;
          const formattedItemVersion = formatVersion(item.version || '');
          const versionLabel = item.version ? formattedItemVersion : 'installed';
          return (
            <div className="installed-version" key={item.path} title={item.path}>
              <span>{installedLabel}{statusSuffix}</span>
              <span className="installed-version-meta">
                {itemSizeLabel && <span className="installed-size-tag">{itemSizeLabel} ·</span>}
                <span>{versionLabel}</span>
                <button
                  type="button"
                  className="icon-button inline-copy-button"
                  onClick={() => {
                    void (async () => {
                      try {
                        await navigator.clipboard.writeText(item.path);
                        onNotice?.({ kind: 'success', message: 'Copied path to clipboard.' });
                      } catch {
                        onNotice?.({ kind: 'error', message: 'Could not copy path to clipboard.' });
                      }
                    })();
                  }}
                  aria-label={`Copy ${plugin.name} ${item.format} path`}
                  title={`Copy ${item.path}`}
                >
                  <Copy size={12} />
                </button>
                {onOpenFolder && plugin.installed.length > 1 && (
                  <button type="button" className="icon-button inline-folder-button" onClick={() => void onOpenFolder(item.path)} disabled={Boolean(busy)} aria-label={`Open ${plugin.name} ${item.format} folder`} title={`Open ${item.path}`}>
                    <FolderOpen size={12} />
                  </button>
                )}
                {plugin.installed.length > 1 && (
                  <button type="button" className="icon-button inline-remove-button" onClick={() => setRemoveTargets([item.format])} disabled={Boolean(busy)} aria-label={`Remove ${plugin.name} ${item.format}`} title={`Remove ${installedLabel}`}>
                    <Trash2 size={12} />
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    )}
    <div className="detail-links">
      <button title={`Open ${plugin.name} repository on GitHub`} onClick={() => void openExternal(plugin.url)}><Github size={14} /><span>Release page</span><ArrowUpRight size={13} /></button>
      {release && <button title={`Open ${plugin.name} release notes on GitHub`} onClick={() => void openExternal(release.url)}><ExternalLink size={14} /><span>Release notes</span><ArrowUpRight size={13} /></button>}
      {onInstallLocalFile && <button type="button" title={`Install ${plugin.name} from a local .zip or .tar.gz file`} disabled={Boolean(busy)} onClick={() => void onInstallLocalFile()}><FolderOpen size={14} /><span>Install from local archive…</span></button>}
    </div>
    </div>
    {removeTargets && <ConfirmDialog title={`Remove ${plugin.name}?`} description={`This removes ${plugin.name} (${removeTargets.map(target => platformProfile.formatShortLabels[target]).join(' and ')}) from your computer.`} cancelLabel="Keep plugin" actionLabel="Remove plugin" danger={true} busy={Boolean(busy)} onCancel={() => setRemoveTargets(null)} onConfirm={async () => { if (await uninstall(removeTargets, { unmanaged: true })) setRemoveTargets(null); }} />}
    {confirmReplace && <ConfirmDialog title={`Replace existing ${plugin.name}?`} description={`An unmanaged ${formats.map(target => platformProfile.formatShortLabels[target]).join(', ')} plugin already exists in your installation folder. OpenVST Manager will replace it with version ${formatVersion(release?.tag ?? '')} and manage it.`} cancelLabel="Keep existing" actionLabel="Replace and install" danger={false} busy={Boolean(busy)} onCancel={() => setConfirmReplace(false)} onConfirm={async () => { if (release && await install(release.tag, formats, { overwrite: true })) setConfirmReplace(false); }} />}
    {showScreenshotModal && shotSrc && !imageFailed && <ScreenshotDialog name={plugin.name} src={shotSrc} onClose={() => setShowScreenshotModal(false)} />}
  </aside>;
}

function ScreenshotDialog({ name, src, onClose }: { name: string; src: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); previousFocus?.focus(); };
  }, []);
  return (
    <dialog
      ref={ref}
      className="confirm-dialog screenshot-dialog"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      aria-labelledby="screenshot-dialog-title"
    >
      <div className="screenshot-dialog-content">
        <div className="screenshot-dialog-header">
          <h2 id="screenshot-dialog-title">{name}</h2>
          <button autoFocus type="button" className="button button-secondary button-small" title="Close screenshot preview" onClick={onClose}>
            <X size={13} />Close
          </button>
        </div>
        <div className="screenshot-dialog-stage">
          <img src={src} alt={`${name} full size interface preview`} />
        </div>
      </div>
    </dialog>
  );
}

function ConfirmDialog({ title, description, busy, actionLabel = 'Remove plugin', cancelLabel = 'Keep plugin', danger = true, onCancel, onConfirm }: {
  title: string; description: string; busy: boolean; actionLabel?: string; cancelLabel?: string; danger?: boolean; onCancel: () => void; onConfirm: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); previousFocus?.focus(); };
  }, []);
  return <dialog ref={ref} className="confirm-dialog" onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }} onClick={event => { if (event.target === event.currentTarget && !busy) onCancel(); }} aria-labelledby="confirm-title" aria-describedby="confirm-description"><div className="dialog-content"><span className="dialog-icon">{danger ? <Trash2 size={22} strokeWidth={1.5} /> : <Download size={22} strokeWidth={1.5} />}</span><h2 id="confirm-title">{title}</h2><p id="confirm-description">{description}</p><div className="dialog-actions"><button autoFocus className="button button-secondary" title={cancelLabel} disabled={busy} onClick={onCancel}>{cancelLabel}</button><button className={`button ${danger ? 'button-danger' : 'button-primary'}`} title={actionLabel} disabled={busy} onClick={() => void onConfirm()}>{busy ? <LoaderCircle size={14} className="spin" /> : danger ? <Trash2 size={14} /> : <Download size={14} />}{busy ? 'Working…' : actionLabel}</button></div></div></dialog>;
}

function UpdateModal({
  update,
  busy,
  progress,
  openExternal,
  onClose,
  onInstall,
}: {
  update: AppUpdateInfo;
  busy: Busy;
  progress: Progress | null;
  openExternal: (url: string) => Promise<void>;
  onClose: () => void;
  onInstall: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const isUpdating = busy?.id === 'manager-update' || progress?.phase?.includes('update');
  const percent = typeof progress?.percent === 'number' ? progress.percent : undefined;
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); previousFocus?.focus(); };
  }, []);

  return (
    <dialog
      ref={ref}
      className="confirm-dialog update-dialog"
      onCancel={event => { event.preventDefault(); if (!isUpdating) onClose(); }}
      onClick={event => { if (event.target === event.currentTarget && !isUpdating) onClose(); }}
      aria-labelledby="update-title"
    >
      <div className="dialog-content">
        <span className="dialog-icon update-dialog-icon"><Sparkles size={22} strokeWidth={1.5} /></span>
        <h2 id="update-title">Update OpenVST Manager</h2>
        <p className="update-version-tag">
          Version {update.latestVersion} is available (current: {update.currentVersion}).
        </p>
        {update.notes ? (
          <div className="update-notes-box">
            <h3>Release notes</h3>
            <ReleaseNotesBody notes={update.notes} />
          </div>
        ) : null}
        {isUpdating && (
          <div className="install-progress" role="status" style={{ marginTop: '14px' }}>
            <div className={`progress-track ${percent === undefined ? 'indeterminate' : ''}`}>
              <span style={percent === undefined ? undefined : { width: `${percent}%` }} />
            </div>
            <p>{progress?.message || 'Downloading update…'}</p>
          </div>
        )}
        <div className="dialog-actions">
          {update.url && update.autoInstallSupported && (
            <button type="button" className="button button-quiet" title="Open release page on GitHub" disabled={Boolean(isUpdating)} onClick={() => void openExternal(update.url!)} style={{ marginRight: 'auto' }}>
              <ExternalLink size={13} />View release
            </button>
          )}
          <button autoFocus className="button button-secondary" title="Dismiss this update prompt" disabled={Boolean(isUpdating)} onClick={onClose}>
            Later
          </button>
          {update.autoInstallSupported ? (
            <button className="button button-primary" title="Download, verify, and launch the update installer" disabled={Boolean(isUpdating)} onClick={() => void onInstall()}>
              {isUpdating ? <LoaderCircle size={14} className="spin" /> : <Download size={14} />}
              {isUpdating ? 'Updating…' : 'Install and restart'}
            </button>
          ) : update.url ? (
            <button className="button button-primary" title="Download the latest release from GitHub" onClick={() => { void openExternal(update.url!); onClose(); }}>
              <ExternalLink size={14} />Download release
            </button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}

function WhatsNewDialog({
  entries,
  showAfterUpdates,
  onToggleShowAfterUpdates,
  onCopy,
  onClose,
}: {
  entries: UpdatedPluginNotes[];
  showAfterUpdates: boolean;
  onToggleShowAfterUpdates: (next: boolean) => void;
  onCopy: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); previousFocus?.focus(); };
  }, []);
  const heading = entries.length === 1 ? `What’s new in ${entries[0].name}` : `What’s new (${entries.length} plugins)`;
  return (
    <dialog
      ref={ref}
      className="confirm-dialog update-dialog whats-new-dialog"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      aria-labelledby="whats-new-title"
    >
      <div className="dialog-content">
        <span className="dialog-icon update-dialog-icon"><Sparkles size={22} strokeWidth={1.5} /></span>
        <h2 id="whats-new-title">{heading}</h2>
        <div className="whats-new-list">
          {entries.map(entry => {
            const populated = entry.releases.filter(rel => hasReleaseNotesContent(rel.notes));
            return (
              <section className="whats-new-item" key={entry.id}>
                <div className="whats-new-item-header">
                  <strong>{entry.name}</strong>
                  <span className="whats-new-version">{entry.fromVersion} → {entry.toVersion}</span>
                </div>
                {populated.length === 0 && (
                  <p className="release-notes-empty">Updated to version {entry.toVersion}.</p>
                )}
                {populated.map(rel => (
                  <div className="whats-new-release" key={rel.tag}>
                    {populated.length > 1 && <p className="row-notes-kicker">v{formatVersion(rel.tag)}</p>}
                    <ReleaseNotesBody notes={rel.notes} />
                  </div>
                ))}
              </section>
            );
          })}
        </div>
        <div className="whats-new-footer">
          <label className={`format-chip ${showAfterUpdates ? 'checked' : ''}`} title="Show What's New after updating plugins">
            <input
              type="checkbox"
              checked={showAfterUpdates}
              aria-label="Show What’s New after updates"
              title="Show What's New after updating plugins"
              onChange={() => onToggleShowAfterUpdates(!showAfterUpdates)}
            />
            <span className="checkbox-mark">{showAfterUpdates && <Check size={10} strokeWidth={2.5} />}</span>
            <span>Show after updates</span>
          </label>
          <div className="dialog-actions">
            <button type="button" className="button button-secondary" title="Copy these release notes as Markdown" onClick={onCopy}>
              <Copy size={14} />Copy as Markdown
            </button>
            <button autoFocus type="button" className="button button-primary" title="Close update notes" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

function SettingsPanel({ state, manager, busy, save, onStateChange, onError, onNotice, openExternal, onOpenFolder, onInstallManagerUpdate, operate }: {
  state: ManagerState; manager: ManagerAPI; busy: Busy;
  save: (settings: Partial<Settings>) => Promise<boolean>;
  onStateChange: (next: ManagerState) => void;
  onError: (message: string) => void;
  onNotice: (notice: Notice) => void;
  openExternal: (url: string) => Promise<void>;
  onOpenFolder?: (folder: string) => Promise<void>;
  onInstallManagerUpdate: () => Promise<void>;
  operate: (id: string, action: string, operation: () => Promise<ManagerState>, success?: string) => Promise<boolean>;
}) {
  const normalize = (p: string) => {
    const trimmed = (p || '').trim();
    if (state.platform === 'win32') return trimmed.replace(/[\\/]+/g, '\\').replace(/\\$/, '').toLowerCase();
    return trimmed.replace(/\/+$/, '');
  };
  const isAbsolutePath = (p: string) => {
    const trimmed = (p || '').trim();
    if (!trimmed) return false;
    return state.platform === 'win32'
      ? (/^[a-zA-Z]:[\\/]/.test(trimmed) || /^\\\\[^\\]/.test(trimmed))
      : trimmed.startsWith('/');
  };

  const platformProfile = PLATFORM_UI[state.platform] ?? PLATFORM_UI.linux;
  const formats = platformProfile.formats;
  const supportsDesktopShortcuts = platformProfile.supportsDesktopShortcuts;
  const platformFallbacks = FALLBACK_PATHS_BY_PLATFORM[state.platform] ?? FALLBACK_PATHS_BY_PLATFORM.linux;
  const resolveSavedPath = (format: PluginFormat) =>
    state.settings.paths?.[format] || state.defaultPaths?.[format] || platformFallbacks[format];

  const getOptions = (format: PluginFormat): PathOption[] => {
    if (state.pathOptions?.[format]?.length) return state.pathOptions[format]!;
    if (state.platform === 'win32') {
      if (format === 'Standalone') {
        const hasAppDataStandalone = Boolean(draft.paths.Standalone?.toLowerCase().includes('appdata'));
        const userStandalone = hasAppDataStandalone ? draft.paths.Standalone! : 'C:\\Users\\User\\AppData\\Local\\Programs\\OpenVST Standalone';
        return [
          { label: 'User folder', path: userStandalone },
          { label: 'Program Files', path: 'C:\\Program Files\\OpenVST Standalone' },
        ];
      }
      const hasAppDataPath = Boolean(draft.paths[format]?.toLowerCase().includes('appdata'));
      const userPath = hasAppDataPath ? draft.paths[format]! : 'C:\\Users\\User\\AppData\\Local\\Programs\\Common\\VST3';
      return [
        { label: 'User folder', path: userPath },
        { label: 'Program Files', path: 'C:\\Program Files\\Common Files\\VST3' },
      ];
    }
    if (state.platform === 'darwin') {
      if (format === 'Standalone') {
        return [
          { label: 'User folder (~/Applications)', path: '~/Applications' },
          { label: 'System folder (/Applications)', path: '/Applications' },
        ];
      }
      return [
        { label: 'User folder (~/Library)', path: format === 'AU' ? '~/Library/Audio/Plug-Ins/Components' : '~/Library/Audio/Plug-Ins/VST3' },
        { label: 'System folder (/Library)', path: format === 'AU' ? '/Library/Audio/Plug-Ins/Components' : '/Library/Audio/Plug-Ins/VST3' },
      ];
    }
    if (format === 'Standalone') {
      return [
        { label: 'User folder (~/.local/bin)', path: '~/.local/bin' },
        { label: 'System folder (/usr/local/bin)', path: '/usr/local/bin' },
      ];
    }
    return [
      { label: 'User folder (~/.vst3)', path: '~/.vst3' },
      { label: 'System folder (/usr/lib/vst3)', path: '/usr/lib/vst3' },
    ];
  };

  const buildInitialPaths = (): Partial<Record<PluginFormat, string>> => {
    const initial: Partial<Record<PluginFormat, string>> = { ...state.settings.paths };
    formats.forEach(format => {
      if (!initial[format]) initial[format] = resolveSavedPath(format);
    });
    return initial;
  };

  const [draft, setDraft] = useState<Settings>(() => ({
    includePrereleases: state.settings.includePrereleases ?? false,
    autoCheckAppUpdates: state.settings.autoCheckAppUpdates ?? true,
    showNotesAfterUpdate: state.settings.showNotesAfterUpdate ?? true,
    paths: buildInitialPaths(),
    backupFolder: state.settings.backupFolder || state.defaultBackupFolder || '',
    preferredFormats: Array.isArray(state.settings.preferredFormats) ? [...state.settings.preferredFormats] : (state.platform === 'darwin' ? ['VST3', 'AU'] : ['VST3']),
    groupFormats: { ...(state.settings.groupFormats ?? {}) },
    pluginFormats: { ...(state.settings.pluginFormats ?? {}) },
    createDesktopShortcuts: state.settings.createDesktopShortcuts ?? false,
    groupDesktopShortcuts: { ...(state.settings.groupDesktopShortcuts ?? {}) },
    pluginDesktopShortcuts: { ...(state.settings.pluginDesktopShortcuts ?? {}) },
    githubToken: '',
  }));

  const [choosing, setChoosing] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [clearGithubToken, setClearGithubToken] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [activityLines, setActivityLines] = useState<string[] | null>(null);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [showBackups, setShowBackups] = useState(false);
  const [backupList, setBackupList] = useState<BackupList | null>(null);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [deletingBackup, setDeletingBackup] = useState<string | null>(null);
  const [confirmRestoreBackup, setConfirmRestoreBackup] = useState<BackupEntry | null>(null);
  const [syncingShortcuts, setSyncingShortcuts] = useState(false);
  const [importedSetup, setImportedSetup] = useState<SetupImportResult | null>(null);
  const initialDraft = (): Settings => ({
    includePrereleases: state.settings.includePrereleases ?? false,
    autoCheckAppUpdates: state.settings.autoCheckAppUpdates ?? true,
    showNotesAfterUpdate: state.settings.showNotesAfterUpdate ?? true,
    paths: buildInitialPaths(),
    backupFolder: state.settings.backupFolder || state.defaultBackupFolder || '',
    preferredFormats: Array.isArray(state.settings.preferredFormats) ? [...state.settings.preferredFormats] : (state.platform === 'darwin' ? ['VST3', 'AU'] : ['VST3']),
    groupFormats: { ...(state.settings.groupFormats ?? {}) },
    pluginFormats: { ...(state.settings.pluginFormats ?? {}) },
    createDesktopShortcuts: state.settings.createDesktopShortcuts ?? false,
    groupDesktopShortcuts: { ...(state.settings.groupDesktopShortcuts ?? {}) },
    pluginDesktopShortcuts: { ...(state.settings.pluginDesktopShortcuts ?? {}) },
    githubToken: '',
  });
  const savedGroupFormatsJson = JSON.stringify(state.settings.groupFormats ?? {});
  const draftGroupFormatsJson = JSON.stringify(draft.groupFormats ?? {});
  const savedPluginFormatsJson = JSON.stringify(state.settings.pluginFormats ?? {});
  const draftPluginFormatsJson = JSON.stringify(draft.pluginFormats ?? {});
  const savedGroupShortcutsJson = JSON.stringify(state.settings.groupDesktopShortcuts ?? {});
  const draftGroupShortcutsJson = JSON.stringify(draft.groupDesktopShortcuts ?? {});
  const savedPluginShortcutsJson = JSON.stringify(state.settings.pluginDesktopShortcuts ?? {});
  const draftPluginShortcutsJson = JSON.stringify(draft.pluginDesktopShortcuts ?? {});
  const changed =
    draft.includePrereleases !== (state.settings.includePrereleases ?? false) ||
    draft.autoCheckAppUpdates !== (state.settings.autoCheckAppUpdates ?? true) ||
    (draft.showNotesAfterUpdate ?? true) !== (state.settings.showNotesAfterUpdate ?? true) ||
    (draft.backupFolder || '') !== (state.settings.backupFolder || state.defaultBackupFolder || '') ||
    Boolean((draft.githubToken || '').trim()) ||
    clearGithubToken ||
    draftGroupFormatsJson !== savedGroupFormatsJson ||
    draftPluginFormatsJson !== savedPluginFormatsJson ||
    draftGroupShortcutsJson !== savedGroupShortcutsJson ||
    draftPluginShortcutsJson !== savedPluginShortcutsJson ||
    Boolean(draft.createDesktopShortcuts) !== Boolean(state.settings.createDesktopShortcuts) ||
    JSON.stringify(draft.preferredFormats) !== JSON.stringify(state.settings.preferredFormats ?? (state.platform === 'darwin' ? ['VST3', 'AU'] : ['VST3'])) ||
    formats.some(format => (draft.paths[format] || '') !== resolveSavedPath(format));

  const strayInstalls = state.plugins.flatMap(plugin =>
    plugin.installed
      .filter(item => item.managed && item.locationMismatch)
      .map(item => ({ plugin, item }))
  );

  const handleMoveAll = async () => {
    if (!manager.moveAll) return;
    await operate('all', 'Moving plugins', () => manager.moveAll!(), 'Installed plugins moved to current folder.');
  };

  const choose = async (format: PluginFormat) => {
    setChoosing(true);
    try {
      const path = await manager.chooseDirectory(format);
      if (path) setDraft(current => ({ ...current, paths: { ...current.paths, [format]: path } }));
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setChoosing(false);
    }
  };

  const chooseBackup = async () => {
    if (!manager.chooseBackupDirectory) return;
    setChoosing(true);
    try {
      const path = await manager.chooseBackupDirectory();
      if (path) setDraft(current => ({ ...current, backupFolder: path }));
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setChoosing(false);
    }
  };

  const handleCheckUpdate = async () => {
    if (!manager.checkAppUpdate) return;
    setCheckingUpdates(true);
    try {
      let checked: AppUpdateInfo | null = null;
      await operate('check-update', 'Checking manager updates', async () => {
        checked = await manager.checkAppUpdate!();
        return await manager.getState();
      });
      if (checked) {
        const update = checked as AppUpdateInfo;
        onNotice(
          update.error
            ? { kind: 'error', message: update.error }
            : update.available
              ? { kind: 'success', message: `OpenVST Manager v${update.latestVersion} is available.` }
              : { kind: 'success', message: `OpenVST Manager is up to date (v${state.appVersion}).` }
        );
      }
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleInstallUpdate = onInstallManagerUpdate;

  const loadActivityLog = async () => {
    if (!manager.getActivityLog) return;
    setLoadingActivity(true);
    try {
      setActivityLines(await manager.getActivityLog());
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setLoadingActivity(false);
    }
  };

  const handleClearActivityLog = async () => {
    if (!manager.clearActivityLog) return;
    try {
      await manager.clearActivityLog();
      setActivityLines([]);
      onNotice({ kind: 'success', message: 'Activity log cleared.' });
    } catch (error) {
      onError(errorMessage(error));
    }
  };

  const loadBackups = async () => {
    if (!manager.listBackups) return;
    setLoadingBackups(true);
    try {
      setBackupList(await manager.listBackups());
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleDeleteBackup = async (name: string) => {
    if (!manager.deleteBackup) return;
    setDeletingBackup(name);
    try {
      setBackupList(await manager.deleteBackup(name));
      onNotice({ kind: 'success', message: `Deleted backup ${name}.` });
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setDeletingBackup(null);
    }
  };

  const handleRestoreBackup = async (entry: BackupEntry) => {
    if (!manager.restoreBackup) return;
    const label = entry.pluginName || entry.name;
    const ok = await operate(entry.pluginId || 'backup', 'Restoring', () => manager.restoreBackup!(entry.name), `Restored ${label} from backup.`);
    if (ok) {
      setConfirmRestoreBackup(null);
      void loadBackups();
    }
  };

  const handleSyncShortcuts = async () => {
    if (!manager.syncDesktopShortcuts) return;
    setSyncingShortcuts(true);
    try {
      const result = await manager.syncDesktopShortcuts();
      onStateChange(result.state);
      const removedPart = result.removed > 0 ? `, removed ${result.removed}` : '';
      onNotice({ kind: 'success', message: `Synced ${result.synced} desktop shortcut${result.synced === 1 ? '' : 's'}${removedPart}.` });
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setSyncingShortcuts(false);
    }
  };

  const handleExportSetup = async () => {
    if (!manager.exportSetup) return;
    try {
      const exported = await manager.exportSetup();
      if (exported) {
        onNotice({ kind: 'success', message: `Exported setup (${exported.installedCount} installed plugin${exported.installedCount === 1 ? '' : 's'}).` });
      }
    } catch (error) {
      onError(errorMessage(error));
    }
  };

  const handleImportSetup = async () => {
    if (!manager.importSetup) return;
    try {
      const imported = await manager.importSetup();
      if (!imported) return;
      onStateChange(imported.state);
      setImportedSetup(imported);
      const missingCount = imported.missingIds.length;
      const summary = missingCount > 0
        ? `Imported setup (${missingCount} plugin${missingCount === 1 ? '' : 's'} ready to install).`
        : 'Imported setup preferences.';
      onNotice({ kind: 'success', message: summary });
    } catch (error) {
      onError(errorMessage(error));
    }
  };

  const handleClearCache = async () => {
    if (!manager.clearCache) return;
    await operate('refresh', 'Clearing cache and refreshing', () => manager.clearCache!(), 'Cache cleared and releases refreshed.');
  };

  const isBackupDefault = !draft.backupFolder || normalize(draft.backupFolder) === normalize(state.defaultBackupFolder || '');
  const canSaveSettings =
    changed &&
    !busy &&
    !choosing &&
    !formats.some(format => !isAbsolutePath(draft.paths[format] || '')) &&
    (!draft.backupFolder.trim() || isAbsolutePath(draft.backupFolder));

  const submitSettings = useCallback(() => {
    const trimmedToken = (draft.githubToken || '').trim();
    const nextPaths: Partial<Record<PluginFormat, string>> = {};
    formats.forEach(format => {
      const value = (draft.paths[format] || '').trim();
      if (value && (state.settings.paths?.[format] || value !== resolveSavedPath(format))) {
        nextPaths[format] = value;
      }
    });
    const hasNextPaths = Object.keys(nextPaths).length > 0;
    const shortcutPayload: Partial<Settings> = {
      createDesktopShortcuts: Boolean(draft.createDesktopShortcuts),
      groupDesktopShortcuts: draft.groupDesktopShortcuts,
      pluginDesktopShortcuts: draft.pluginDesktopShortcuts,
    };
    const clearTokenPatch: Partial<Settings> = clearGithubToken ? { githubToken: '' } : {};
    const tokenPatch: Partial<Settings> = trimmedToken ? { githubToken: trimmedToken } : clearTokenPatch;
    const payload: Partial<Settings> = {
      includePrereleases: draft.includePrereleases,
      autoCheckAppUpdates: draft.autoCheckAppUpdates,
      showNotesAfterUpdate: draft.showNotesAfterUpdate ?? true,
      preferredFormats: draft.preferredFormats,
      groupFormats: draft.groupFormats,
      pluginFormats: draft.pluginFormats,
      ...(supportsDesktopShortcuts ? shortcutPayload : {}),
      ...(hasNextPaths ? { paths: nextPaths } : {}),
      backupFolder: (draft.backupFolder || '').trim(),
      ...tokenPatch,
    };
    setDraft(current => ({ ...current, githubToken: '' }));
    setClearGithubToken(false);
    void save(payload);
  }, [draft, formats, state.settings.paths, supportsDesktopShortcuts, clearGithubToken, save]);

  useEffect(() => {
    const onSaveKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && canSaveSettings) {
        event.preventDefault();
        submitSettings();
      }
    };
    window.addEventListener('keydown', onSaveKey);
    return () => window.removeEventListener('keydown', onSaveKey);
  }, [canSaveSettings, submitSettings]);

  return (
    <div className="settings-panel">
      {/* 1. Installation Folders */}
      <section className="settings-section">
        <h2>Installation folders</h2>
        <p>Where each format is installed. A location that does not exist yet is created by the first install.</p>
        {formats.map(format => {
          const options = getOptions(format);
          const currentPath = draft.paths[format] || '';
          const defaultPath = state.defaultPaths?.[format] || platformFallbacks[format];
          const isDefault = normalize(currentPath) === normalize(defaultPath);
          const matchingOption = options.find(opt => normalize(opt.path) === normalize(currentPath));
          const selectValue = matchingOption ? matchingOption.path : '__custom__';
          const folderHeading = platformProfile.formatFullLabels[format];
          const ariaPrefix = FORMAT_ARIA_NAMES[format];

          const isReadOnly = normalize(currentPath) === normalize(resolveSavedPath(format)) && state.pathWritable?.[format] === false;

          return (
            <div className="path-setting" key={format}>
              <div className="path-header">
                <label htmlFor={`path-select-${format}`}>{folderHeading}</label>
                <span className="path-badges">
                  {isReadOnly && <span className="path-badge badge-warning">Read-only</span>}
                  <span className={`path-badge ${isDefault ? 'badge-default' : 'badge-custom'}`}>
                    {isDefault ? 'Default' : 'Custom'}
                  </span>
                </span>
              </div>
              <div className="path-preset-select">
                <select
                  id={`path-select-${format}`}
                  aria-label={`${ariaPrefix} location`}
                  title={`Select a preset ${folderHeading} folder`}
                  value={selectValue}
                  onChange={event => {
                    const next = event.target.value;
                    if (next !== '__custom__') setDraft(current => ({ ...current, paths: { ...current.paths, [format]: next } }));
                  }}
                  disabled={Boolean(busy) || choosing}
                >
                  {options.map(option => (
                    <option key={option.path} value={option.path}>{option.label} ({option.path})</option>
                  ))}
                  <option value="__custom__">Custom folder…</option>
                </select>
                <ChevronDown size={14} />
              </div>
              <div className="path-control">
                <Folder size={17} />
                <input
                  id={`path-${format}`}
                  aria-label={`${ariaPrefix} path`}
                  title={`Enter the ${folderHeading} installation path`}
                  value={draft.paths[format] || ''}
                  onChange={event => setDraft(current => ({ ...current, paths: { ...current.paths, [format]: event.target.value } }))}
                  spellCheck={false}
                  autoComplete="off"
                  disabled={Boolean(busy) || choosing}
                />
                <button
                  type="button"
                  className="button button-secondary button-small"
                  title="Reset to default folder"
                  disabled={Boolean(busy) || choosing || isDefault}
                  onClick={() => {
                    if (defaultPath) setDraft(current => ({ ...current, paths: { ...current.paths, [format]: defaultPath } }));
                  }}
                >
                  <RotateCcw size={12} />Default
                </button>
                {onOpenFolder && (
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    title={normalize(currentPath) === normalize(resolveSavedPath(format)) ? `${platformProfile.revealFolderLabel} (${folderHeading})` : 'Save changes before opening folder'}
                    disabled={Boolean(busy) || choosing || !currentPath.trim() || normalize(currentPath) !== normalize(resolveSavedPath(format))}
                    onClick={() => void onOpenFolder(currentPath)}
                  >
                    <FolderOpen size={12} />Open
                  </button>
                )}
                <button className="button button-secondary" title={`Choose a ${folderHeading} folder`} onClick={() => void choose(format)} disabled={Boolean(busy) || choosing}>
                  Browse
                </button>
              </div>
              {currentPath.trim() && !isAbsolutePath(currentPath) && (
                <p className="path-error">Enter an absolute folder path.</p>
              )}
              {isReadOnly && (
                <p className="path-error">{platformProfile.readOnlyFolderHint}</p>
              )}
            </div>
          );
        })}
        <p className="settings-hint">{platformProfile.dawHint}</p>
      </section>

      {/* 2. Stray Installs (From TUS: Still installed where they no longer belong) */}
      {strayInstalls.length > 0 && (
        <section className="settings-section stray-installs-section">
          <div className="section-header-row">
            <h2>Still installed where they no longer belong</h2>
            <button
              className="button button-secondary button-small"
              title="Move all plugins from previous folders to current folders"
              disabled={Boolean(busy)}
              onClick={() => void handleMoveAll()}
            >
              <Folder size={14} />Move all to current folder
            </button>
          </div>
          <p>These plugins stay in an earlier folder. Move them to your current folder or remove them.</p>
          <div className="stray-install-list">
            {strayInstalls.map(({ plugin, item }) => (
              <div className="stray-install-row" key={`${plugin.id}-${item.format}-${item.path}`}>
                <div className="stray-install-info">
                  <span className="stray-install-name">{plugin.name} ({platformProfile.formatShortLabels[item.format]})</span>
                  <span className="stray-install-path" title={item.path}>{item.path}</span>
                </div>
                <div className="stray-install-actions">
                  <button
                    className="button button-secondary button-small"
                    title={`Move ${plugin.name} (${platformProfile.formatShortLabels[item.format]}) to current folder`}
                    disabled={Boolean(busy)}
                    onClick={() => void operate(plugin.id, 'Moving', () => manager.move ? manager.move({ id: plugin.id, formats: [item.format], overwrite: true }) : manager.install({ id: plugin.id, tag: plugin.releases[0]?.tag ?? '', formats: [item.format], overwrite: true }), `${plugin.name} moved to current folder.`)}
                  >
                    Move
                  </button>
                  <button
                    className="button button-danger button-small"
                    title={`Remove ${plugin.name} (${platformProfile.formatShortLabels[item.format]})`}
                    disabled={Boolean(busy)}
                    onClick={() => void operate(plugin.id, 'Removing', () => manager.uninstall({ id: plugin.id, formats: [item.format], unmanaged: true }), `${plugin.name} removed.`)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Backups Folder (From TUS) */}
      <section className="settings-section">
        <div className="path-header">
          <h2>Backups</h2>
          <span className="path-badges">
            {state.pathWritable?.backup === false && normalize(draft.backupFolder) === normalize(state.settings.backupFolder || state.defaultBackupFolder || '') && (
              <span className="path-badge badge-warning">Read-only</span>
            )}
            <span className={`path-badge ${isBackupDefault ? 'badge-default' : 'badge-custom'}`}>
              {isBackupDefault ? 'Default' : 'Custom'}
            </span>
          </span>
        </div>
        <p>The manager backs up replaced plugins here. Earlier backups stay in their previous folder.</p>
        <div className="path-control">
          <Folder size={17} />
          <input
            id="backup-folder-input"
            aria-label="Backup folder path"
            title="Enter the backup folder path"
            value={draft.backupFolder}
            onChange={event => setDraft(current => ({ ...current, backupFolder: event.target.value }))}
            spellCheck={false}
            autoComplete="off"
            disabled={Boolean(busy) || choosing}
          />
          <button
            type="button"
            className="button button-secondary button-small"
            title="Reset to default backup folder"
            disabled={Boolean(busy) || choosing || isBackupDefault}
            onClick={() => {
              if (state.defaultBackupFolder) {
                setDraft(current => ({ ...current, backupFolder: state.defaultBackupFolder! }));
              }
            }}
          >
            <RotateCcw size={12} />Default
          </button>
          {onOpenFolder && (
            <button
              type="button"
              className="button button-secondary button-small"
              title={normalize(draft.backupFolder) === normalize(state.settings.backupFolder || state.defaultBackupFolder || '') ? `${platformProfile.revealFolderLabel} (Backups)` : 'Save changes before opening folder'}
              disabled={Boolean(busy) || choosing || !draft.backupFolder.trim() || normalize(draft.backupFolder) !== normalize(state.settings.backupFolder || state.defaultBackupFolder || '')}
              onClick={() => void onOpenFolder(draft.backupFolder)}
            >
              <FolderOpen size={12} />Open
            </button>
          )}
          <button
            className="button button-secondary"
            title="Choose a backup folder"
            onClick={() => void chooseBackup()}
            disabled={Boolean(busy) || choosing || !manager.chooseBackupDirectory}
          >
            Browse
          </button>
        </div>
        {draft.backupFolder.trim() && !isAbsolutePath(draft.backupFolder) && (
          <p className="path-error">Enter an absolute folder path.</p>
        )}
        {state.pathWritable?.backup === false && normalize(draft.backupFolder) === normalize(state.settings.backupFolder || state.defaultBackupFolder || '') && (
          <p className="path-error">{platformProfile.readOnlyBackupHint}</p>
        )}
        {manager.listBackups && (
          <div className="activity-log-wrap">
            <div className="activity-log-controls">
              <button
                type="button"
                className="notes-toggle"
                aria-expanded={showBackups}
                title={showBackups ? 'Hide saved backups' : 'Show saved backups'}
                onClick={() => {
                  const next = !showBackups;
                  setShowBackups(next);
                  if (next) void loadBackups();
                }}
              >
                <Folder size={13} aria-hidden="true" />
                <span>{showBackups ? 'Hide backups' : 'Show backups'}</span>
              </button>
              {showBackups && backupList && backupList.entries.length > 0 && (() => {
                const totalBackupLabel = formatBytes(backupList.totalBytes);
                return (
                  <span className="backup-summary-meta">
                    {backupList.entries.length} {backupList.entries.length === 1 ? 'backup' : 'backups'}
                    {totalBackupLabel && ` · ${totalBackupLabel}`}
                  </span>
                );
              })()}
            </div>
            {showBackups && (
              <div className="backup-list">
                {loadingBackups && <p className="release-notes-empty">Scanning backups…</p>}
                {!loadingBackups && (!backupList || backupList.entries.length === 0) && (
                  <p className="release-notes-empty">No backups stored yet.</p>
                )}
                {!loadingBackups && backupList && backupList.entries.map(entry => {
                  const dateLabel = new Date(entry.modifiedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
                  const sizeLabel = formatBytes(entry.size);
                  const meta = [sizeLabel, dateLabel].filter(Boolean).join(' · ');
                  return (
                    <div className="backup-row" key={entry.name}>
                      <div className="stray-install-info">
                        <span className="stray-install-name">{entry.name}</span>
                        <span className="stray-install-path">{meta}</span>
                      </div>
                      <div className="stray-install-actions">
                        {entry.canRestore && manager.restoreBackup && (
                          <button
                            type="button"
                            className="button button-secondary button-small"
                            aria-label={`Restore backup ${entry.name}`}
                            title={`Restore ${entry.name} from backup`}
                            disabled={Boolean(busy) || deletingBackup === entry.name}
                            onClick={() => setConfirmRestoreBackup(entry)}
                          >
                            <RotateCcw size={12} />Restore
                          </button>
                        )}
                        {onOpenFolder && (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`Open backup ${entry.name}`}
                            title="Open backup folder"
                            disabled={Boolean(busy) || deletingBackup === entry.name}
                            onClick={() => void onOpenFolder(entry.path)}
                          >
                            <FolderOpen size={13} />
                          </button>
                        )}
                        {manager.deleteBackup && (
                          <button
                            type="button"
                            className="icon-button inline-remove-button"
                            aria-label={`Delete backup ${entry.name}`}
                            title={`Delete ${entry.name}`}
                            disabled={Boolean(busy) || deletingBackup === entry.name}
                            onClick={() => void handleDeleteBackup(entry.name)}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. Preferred Plugin Formats (From TUS selection.xml) */}
      <section className="settings-section">
        <div className="section-header-row">
          <h2>Install formats</h2>
          {formats.length > 1 && (
            <button
              type="button"
              className="button button-quiet button-small"
              title="Toggle all supported formats"
              onClick={() => {
                const allSelected = formats.every(f => draft.preferredFormats.includes(f));
                setDraft(current => ({
                  ...current,
                  preferredFormats: allSelected ? ['VST3'] : [...formats],
                }));
              }}
            >
              {formats.every(f => draft.preferredFormats.includes(f)) ? 'Deselect all' : 'Select all'}
            </button>
          )}
        </div>
        <p>Select default install formats for new installs. Override them per group or per plugin on the main list.</p>
        <div className="format-options">
          {formats.map(format => {
            const optionLabel = platformProfile.formatFullLabels[format];
            const isPreferred = draft.preferredFormats.includes(format);
            const prefTip = `Toggle ${optionLabel} as a global install format`;
            return (
              <label className={`format-option ${isPreferred ? 'checked' : ''}`} key={format} title={prefTip}>
                <input
                  type="checkbox"
                  checked={isPreferred}
                  title={prefTip}
                  onChange={() => {
                    setDraft(current => {
                      const withoutFormat = current.preferredFormats.filter(f => f !== format);
                      const withFormat = [...current.preferredFormats, format];
                      const next = current.preferredFormats.includes(format) ? withoutFormat : withFormat;
                      return { ...current, preferredFormats: next.length ? next : [format] };
                    });
                  }}
                />
                <span className="checkbox-mark">
                  {isPreferred && <Check size={11} strokeWidth={2.4} />}
                </span>
                <span>{optionLabel}</span>
              </label>
            );
          })}
          {supportsDesktopShortcuts && (() => {
            const draftStandaloneSelected = draft.preferredFormats.includes('Standalone');
            const draftShortcutChecked = Boolean(draft.createDesktopShortcuts) && draftStandaloneSelected;
            const shortcutDraftTip = draftStandaloneSelected
              ? `Create ${platformProfile.shortcutPluralLabel} (${platformProfile.shortcutExtension}) for ${platformProfile.formatShortLabels.Standalone} installs`
              : `Select ${platformProfile.formatShortLabels.Standalone} to enable global ${platformProfile.shortcutPluralLabel}`;
            return (
              <label className={`format-option ${draftShortcutChecked ? 'checked' : ''} ${draftStandaloneSelected ? '' : 'disabled-chip'}`} title={shortcutDraftTip}>
                <input
                  type="checkbox"
                  checked={draftShortcutChecked}
                  disabled={Boolean(busy) || !draftStandaloneSelected}
                  title={shortcutDraftTip}
                  onChange={() => setDraft(current => ({ ...current, createDesktopShortcuts: !current.createDesktopShortcuts }))}
                />
                <span className="checkbox-mark">
                  {draftShortcutChecked && <Check size={11} strokeWidth={2.4} />}
                </span>
                <span>Create {platformProfile.shortcutPluralLabel} ({platformProfile.shortcutExtension})</span>
              </label>
            );
          })()}
        </div>
        <div className="group-shortcuts-settings">
          <span className="group-shortcuts-label">{platformProfile.name} formats by group</span>
          <div className="group-format-grid">
            {PLUGIN_TYPE_ORDER.map(groupType => {
              const groupPlugins = state.plugins.filter(plugin => (plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx')) === groupType);
              const groupFormatCounts: Record<PluginFormat, number> = { VST3: 0, AU: 0, Standalone: 0 };
              groupPlugins.forEach(plugin => {
                const desired = resolveDesiredFormats(plugin, draft);
                if (desired.includes('VST3')) groupFormatCounts.VST3 += 1;
                if (desired.includes('AU')) groupFormatCounts.AU += 1;
                if (desired.includes('Standalone')) groupFormatCounts.Standalone += 1;
              });
              return (
                <div className="group-format-row" key={groupType}>
                  <span className="group-format-name">{PLUGIN_TYPE_LABELS[groupType]} ({groupPlugins.length})</span>
                  <div className="format-options">
                    {formats.map(format => {
                      const formatName = platformProfile.formatShortLabels[format];
                      const enabledCount = groupFormatCounts[format];
                      const isGroupChecked = groupPlugins.length > 0 && enabledCount === groupPlugins.length;
                      const groupFormatTip = `Toggle ${formatName} for all ${PLUGIN_TYPE_LABELS[groupType]} plugins`;
                      return (
                        <label className={`format-option ${isGroupChecked ? 'checked' : ''}`} key={format} title={groupFormatTip}>
                          <input
                            type="checkbox"
                            checked={isGroupChecked}
                            disabled={Boolean(busy)}
                            aria-label={`Settings ${PLUGIN_TYPE_LABELS[groupType]} ${formatName}`}
                            title={groupFormatTip}
                            onChange={() => {
                              const groupIds = new Set(groupPlugins.map(plugin => plugin.id));
                              setDraft(current => {
                                const nextPluginFormats: Record<string, PluginFormat[]> = {};
                                const existing = current.pluginFormats ?? {};
                                Object.keys(existing).forEach(pluginId => {
                                  if (!groupIds.has(pluginId)) nextPluginFormats[pluginId] = existing[pluginId];
                                });
                                const baseFormats = (current.groupFormats?.[groupType] ?? current.preferredFormats).filter(f => formats.includes(f));
                                const withoutFormat = baseFormats.filter(f => f !== format);
                                if (isGroupChecked && withoutFormat.length === 0) return current;
                                const withFormat = formats.filter(f => baseFormats.includes(f) || f === format);
                                const nextFormats = isGroupChecked ? withoutFormat : withFormat;
                                return {
                                  ...current,
                                  groupFormats: { ...(current.groupFormats ?? {}), [groupType]: nextFormats },
                                  pluginFormats: nextPluginFormats,
                                };
                              });
                            }}
                          />
                          <span className="checkbox-mark">
                            {isGroupChecked && <Check size={11} strokeWidth={2.4} />}
                          </span>
                          <span>{formatName}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {supportsDesktopShortcuts && (
          <div className="group-shortcuts-settings">
            <div className="group-shortcuts-header">
              <span className="group-shortcuts-label">{platformProfile.shortcutPluralLabel} by group</span>
              {manager.syncDesktopShortcuts && (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  title={`Rebuild missing ${platformProfile.shortcutPluralLabel.toLowerCase()} and remove disabled ones`}
                  disabled={Boolean(busy) || syncingShortcuts}
                  onClick={() => void handleSyncShortcuts()}
                >
                  <RefreshCw size={12} className={syncingShortcuts ? 'spin' : ''} />
                  {syncingShortcuts ? 'Syncing…' : platformProfile.syncShortcutsLabel}
                </button>
              )}
            </div>
            <div className="format-options">
              {PLUGIN_TYPE_ORDER.map(groupType => {
                const groupPlugins = state.plugins.filter(plugin => (plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx')) === groupType);
                const enabledCount = groupPlugins.filter(plugin => resolvePluginDesktopShortcut(plugin, draft)).length;
                const isGroupChecked = groupPlugins.length > 0 && enabledCount === groupPlugins.length;
                const groupShortcutTip = `Toggle ${platformProfile.shortcutPluralLabel.toLowerCase()} for all ${PLUGIN_TYPE_LABELS[groupType]} plugins`;
                return (
                  <label className={`format-option ${isGroupChecked ? 'checked' : ''}`} key={groupType} title={groupShortcutTip}>
                    <input
                      type="checkbox"
                      checked={isGroupChecked}
                      disabled={Boolean(busy)}
                      aria-label={`Settings ${PLUGIN_TYPE_LABELS[groupType]} ${platformProfile.shortcutPluralLabel.toLowerCase()}`}
                      title={groupShortcutTip}
                      onChange={() => {
                        const groupIds = new Set(groupPlugins.map(plugin => plugin.id));
                        setDraft(current => {
                          const nextPluginShortcuts: Record<string, boolean> = {};
                          const existing = current.pluginDesktopShortcuts ?? {};
                          Object.keys(existing).forEach(pluginId => {
                            if (!groupIds.has(pluginId)) nextPluginShortcuts[pluginId] = existing[pluginId];
                          });
                          return {
                            ...current,
                            groupDesktopShortcuts: { ...(current.groupDesktopShortcuts ?? {}), [groupType]: !isGroupChecked },
                            pluginDesktopShortcuts: nextPluginShortcuts,
                          };
                        });
                      }}
                    />
                    <span className="checkbox-mark">
                      {isGroupChecked && <Check size={11} strokeWidth={2.4} />}
                    </span>
                    <span>{PLUGIN_TYPE_LABELS[groupType]} ({enabledCount}/{groupPlugins.length})</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
        {(() => {
          const draftShortcutMap = supportsDesktopShortcuts ? (draft.pluginDesktopShortcuts ?? {}) : {};
          const draftGroupShortcutMap = supportsDesktopShortcuts ? (draft.groupDesktopShortcuts ?? {}) : {};
          const customFormatCount = new Set([
            ...Object.keys(draft.groupFormats ?? {}).map(groupType => `group-format:${groupType}`),
            ...Object.keys(draft.pluginFormats ?? {}),
            ...Object.keys(draftShortcutMap),
            ...Object.keys(draftGroupShortcutMap).map(groupType => `group-shortcut:${groupType}`),
          ]).size;
          if (customFormatCount === 0) return null;
          return (
            <div className="plugin-format-overrides-note">
              <span>
                {customFormatCount} custom {platformProfile.overrideKindLabel} {customFormatCount === 1 ? 'override is' : 'overrides are'} active.
              </span>
              <button
                type="button"
                className="button button-secondary button-small"
                title="Clear all group and plugin overrides in this draft"
                disabled={Boolean(busy)}
                onClick={() => setDraft(current => ({
                  ...current,
                  groupFormats: {},
                  pluginFormats: {},
                  ...(supportsDesktopShortcuts ? { groupDesktopShortcuts: {}, pluginDesktopShortcuts: {} } : {}),
                }))}
              >
                <RotateCcw size={12} />Reset all to global
              </button>
            </div>
          );
        })()}
        {(() => {
          if (!manager.installAll || changed) return null;
          const missingPlugins = state.plugins.filter(plugin => {
            if (plugin.installed.length === 0) return false;
            const release = latestAvailableRelease(plugin);
            if (!release) return false;
            const desired = resolveDesiredFormats(plugin, state.settings).filter(f => releaseSupportsFormat(release, f));
            return desired.some(f => !plugin.installed.some(item => item.format === f));
          });
          if (missingPlugins.length === 0) return null;
          return (
            <div className="plugin-format-overrides-note">
              <span>
                {missingPlugins.length} installed {missingPlugins.length === 1 ? 'plugin is' : 'plugins are'} missing one or more selected formats.
              </span>
              <button
                type="button"
                className="button button-secondary button-small"
                title="Install missing selected formats on installed plugins"
                disabled={Boolean(busy)}
                onClick={() => void operate('all', 'Installing missing formats', () => manager.installAll!({ missingOnly: true }), 'Selected formats installed.')}
              >
                <Download size={12} />Install missing formats
              </button>
            </div>
          );
        })()}
      </section>

      {/* 5. GitHub API Token (From TUS Logins/Credentials) */}
      <section className="settings-section">
        <h2>GitHub Token (Optional)</h2>
        <p>Add a personal access token to raise the GitHub API limit from 60 to 5,000 requests per hour.</p>
        <div className="token-control">
          <input
            id="github-token-input"
            type={showToken ? 'text' : 'password'}
            aria-label="GitHub Personal Access Token"
            title="Enter a GitHub personal access token to raise the API rate limit"
            placeholder={state.settings.hasGithubToken && !clearGithubToken ? 'Token saved (enter new token to replace)' : 'ghp_xxxxxxxxxxxxxxxxxxxx'}
            value={draft.githubToken || ''}
            onChange={event => {
              const value = event.target.value.trim();
              setDraft(current => ({ ...current, githubToken: value }));
              if (value) setClearGithubToken(false);
            }}
            spellCheck={false}
            autoComplete="off"
            disabled={Boolean(busy)}
          />
          <button
            type="button"
            className="icon-button"
            title={showToken ? 'Hide token' : 'Show token'}
            onClick={() => setShowToken(prev => !prev)}
          >
            {showToken ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          {(draft.githubToken || (state.settings.hasGithubToken && !clearGithubToken)) && (
            <button
              type="button"
              className="button button-secondary button-small"
              title="Remove the saved GitHub token"
              onClick={() => {
                setDraft(current => ({ ...current, githubToken: '' }));
                setClearGithubToken(Boolean(state.settings.hasGithubToken));
              }}
            >
              Clear
            </button>
          )}
        </div>
      </section>

      {/* 6. OpenVST Manager Updates (Self-Update) */}
      <section className="settings-section">
        <div className="section-header-row">
          <div>
            <h2>OpenVST Manager updates</h2>
            <p>Check for manager releases on startup or on demand.</p>
          </div>
          <button
            type="button"
            className="button button-secondary button-small"
            title="Check GitHub Releases for a newer manager version"
            disabled={Boolean(busy) || checkingUpdates}
            onClick={handleCheckUpdate}
          >
            <RefreshCw size={13} className={checkingUpdates ? 'spin' : ''} />
            {checkingUpdates ? 'Checking…' : 'Check for updates'}
          </button>
        </div>
        <div className="update-status-row">
          <div className="update-setting-toggle">
            <div>
              <span className="toggle-label">Check for updates automatically</span>
              <span className="toggle-sub">Check GitHub Releases on startup</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.autoCheckAppUpdates}
              aria-label="Check for updates automatically"
              title="Check for OpenVST Manager updates on startup"
              className={`switch ${draft.autoCheckAppUpdates ? 'switch-on' : ''}`}
              disabled={Boolean(busy)}
              onClick={() => setDraft(current => ({ ...current, autoCheckAppUpdates: !current.autoCheckAppUpdates }))}
            >
              <span />
            </button>
          </div>
          {state.appUpdate?.available ? (
            <div className="update-available-banner">
              <div className="update-banner-info">
                <Sparkles size={16} />
                <div>
                  <strong>OpenVST Manager v{state.appUpdate.latestVersion} is available.</strong>
                  <span>You have version {state.appVersion}.</span>
                </div>
              </div>
              {state.appUpdate.autoInstallSupported ? (
                <button
                  type="button"
                  className="button button-primary"
                  title="Download and install the manager update"
                  disabled={Boolean(busy)}
                  onClick={handleInstallUpdate}
                >
                  <Download size={14} />Update now
                </button>
              ) : state.appUpdate.url ? (
                <button
                  type="button"
                  className="button button-primary"
                  title="Open the latest release on GitHub"
                  onClick={() => void openExternal(state.appUpdate!.url!)}
                >
                  <ExternalLink size={14} />Download release
                </button>
              ) : null}
            </div>
          ) : state.appUpdate?.error ? (
            <div className="update-error-note">
              <CircleAlert size={14} /> Could not check for updates: {state.appUpdate.error}
            </div>
          ) : (
            <div className="update-current-note">
              <Check size={14} /> OpenVST Manager is up to date (v{state.appVersion}).
            </div>
          )}
        </div>
      </section>

      <section className="settings-section release-settings">
        <div>
          <h2>What’s New after updates</h2>
          <p>Show release notes after plugin updates so you can review or copy changes.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={draft.showNotesAfterUpdate ?? true}
          aria-label="Show What’s New after updates"
          title="Show a release notes summary after plugin updates"
          className={`switch ${draft.showNotesAfterUpdate !== false ? 'switch-on' : ''}`}
          disabled={Boolean(busy)}
          onClick={() => setDraft(current => ({ ...current, showNotesAfterUpdate: !(current.showNotesAfterUpdate ?? true) }))}
        >
          <span />
        </button>
      </section>

      <section className="settings-section release-settings">
        <div>
          <h2>Prereleases</h2>
          <p>Include prerelease versions when checking for plugin and manager updates.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={draft.includePrereleases}
          aria-label="Include prereleases"
          title="Include prerelease versions when checking for updates"
          className={`switch ${draft.includePrereleases ? 'switch-on' : ''}`}
          disabled={Boolean(busy)}
          onClick={() => setDraft(current => ({ ...current, includePrereleases: !current.includePrereleases }))}
        >
          <span />
        </button>
      </section>

      {/* Actions */}
      <div className="settings-actions">
        <span>{changed ? 'You have unsaved changes.' : 'Your preferences are saved on this computer.'}</span>
        <div className="settings-action-buttons">
          {changed && (
            <button
              type="button"
              className="button button-secondary"
              title="Discard unsaved Settings changes"
              disabled={Boolean(busy) || choosing}
              onClick={() => {
                setDraft(initialDraft());
                setClearGithubToken(false);
              }}
            >
              Discard
            </button>
          )}
          <button
            className="button button-primary"
            title="Save Settings changes (Ctrl+S)"
            disabled={!canSaveSettings}
            onClick={submitSettings}
          >
            {busy?.id === 'settings' ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
            Save changes
          </button>
        </div>
      </div>

      {(manager.clearCache || manager.getActivityLog || manager.openDataFolder) && (
        <section className="settings-section diagnostics-section">
          <div className="section-header-row">
            <div>
              <h2>Diagnostics & cache</h2>
              <p>Transfer your setup, refresh cached metadata, or view recent activity.</p>
            </div>
            <div className="stray-install-actions">
              {manager.exportSetup && (
                <button type="button" className="button button-secondary button-small" title="Save format preferences and installed plugin list to a JSON file" disabled={Boolean(busy)} onClick={() => void handleExportSetup()}>
                  <Download size={13} />Export setup
                </button>
              )}
              {manager.importSetup && (
                <button type="button" className="button button-secondary button-small" title="Load format preferences and plugin list from a JSON setup file" disabled={Boolean(busy)} onClick={() => void handleImportSetup()}>
                  <Upload size={13} />Import setup
                </button>
              )}
              {manager.openDataFolder && (
                <button type="button" className="button button-secondary button-small" title={`${platformProfile.revealFolderLabel} (OpenVST Manager data)`} disabled={Boolean(busy)} onClick={() => void manager.openDataFolder!().catch(err => onError(errorMessage(err)))}>
                  <FolderOpen size={13} />Data folder
                </button>
              )}
              {manager.clearCache && (
                <button type="button" className="button button-secondary button-small" title="Delete cached GitHub responses and refresh" disabled={Boolean(busy)} onClick={() => void handleClearCache()}>
                  <RefreshCw size={13} />Clear cache
                </button>
              )}
            </div>
          </div>
          {importedSetup && importedSetup.missingIds.length > 0 && manager.installAll && (
            <div className="plugin-format-overrides-note">
              <span>
                Imported setup includes {importedSetup.missingIds.length} {importedSetup.missingIds.length === 1 ? 'plugin' : 'plugins'} not installed on this computer.
              </span>
              <button
                type="button"
                className="button button-primary button-small"
                title="Install missing plugins listed in the imported setup"
                disabled={Boolean(busy)}
                onClick={() => {
                  const ids = importedSetup.missingIds;
                  void operate('all', 'Installing imported plugins', () => manager.installAll!({ ids }), 'Imported plugins installed.').then(ok => {
                    if (ok) setImportedSetup(null);
                  });
                }}
              >
                <Download size={12} />Install imported ({importedSetup.missingIds.length})
              </button>
            </div>
          )}
          {manager.getActivityLog && (
            <div className="activity-log-wrap">
              <div className="activity-log-controls">
                <button
                  type="button"
                  className="notes-toggle"
                  aria-expanded={showActivity}
                  title={showActivity ? 'Hide recent activity log' : 'Show recent activity log'}
                  onClick={() => {
                    const next = !showActivity;
                    setShowActivity(next);
                    if (next) void loadActivityLog();
                  }}
                >
                  <History size={13} aria-hidden="true" />
                  <span>{showActivity ? 'Hide recent activity' : 'Show recent activity'}</span>
                </button>
                {showActivity && manager.clearActivityLog && Boolean(activityLines?.length) && (
                  <button
                    type="button"
                    className="notes-toggle"
                    title="Delete all entries from the activity log"
                    disabled={Boolean(busy)}
                    onClick={() => void handleClearActivityLog()}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>Clear log</span>
                  </button>
                )}
              </div>
              {showActivity && (
                <div className="activity-log-box">
                  {loadingActivity ? (
                    <p className="release-notes-empty">Loading activity log…</p>
                  ) : !activityLines?.length ? (
                    <p className="release-notes-empty">No activity recorded yet.</p>
                  ) : (
                    <pre>{activityLines.join('\n')}</pre>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {confirmRestoreBackup && (
        <ConfirmDialog
          title={`Restore ${confirmRestoreBackup.pluginName || confirmRestoreBackup.name}?`}
          description={`This replaces your current installation with backup "${confirmRestoreBackup.name}". Your existing copy will be backed up first.`}
          cancelLabel="Cancel"
          actionLabel="Restore backup"
          danger={false}
          busy={Boolean(busy)}
          onCancel={() => setConfirmRestoreBackup(null)}
          onConfirm={() => handleRestoreBackup(confirmRestoreBackup)}
        />
      )}
      <div className="about-settings">
        <BrandMark size={22} />
        <div>
          <span>OpenVST Manager {state.appVersion}</span>
          <p>{platformName(state.platform)} {state.arch}</p>
        </div>
        <button
          className="button button-quiet"
          title="Open OpenVST Manager releases on GitHub"
          onClick={() => void openExternal('https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest')}
        >
          Manager releases<ArrowUpRight size={13} />
        </button>
      </div>
    </div>
  );
}
