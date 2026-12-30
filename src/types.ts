export type PluginFormat = 'VST3' | 'AU' | 'Standalone';
export type PluginType = 'drum' | 'synth' | 'fx';
export type MenuAction = 'settings' | 'refresh' | 'check-app-update';

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
  digest?: string | null;
  compatible: boolean;
}

export interface PluginRelease {
  tag: string;
  name: string;
  publishedAt: string;
  notes: string;
  url: string;
  prerelease?: boolean;
  assets: ReleaseAsset[];
  availableFormats?: PluginFormat[];
}

export interface InstalledPlugin {
  format: PluginFormat;
  version: string | null;
  path: string;
  managed: boolean;
  locationMismatch?: boolean;
  size?: number;
}

export interface Plugin {
  id: string;
  name: string;
  description: string;
  category: string;
  type?: PluginType;
  cpuGrade?: number;
  cpuPercent?: number;
  installSize?: number;
  repo: string;
  url: string;
  aliases?: string[];
  bundleNames: { VST3: string | string[]; AU?: string | string[]; Standalone?: string | string[] };
  formats: PluginFormat[];
  installed: InstalledPlugin[];
  releases: PluginRelease[];
  error?: string;
  notice?: string;
  screenshotPath?: string;
  screenshotUrl?: string;
  bundledFallback?: boolean;
}

export interface PathOption {
  label: string;
  path: string;
}

export interface Settings {
  includePrereleases: boolean;
  autoCheckAppUpdates: boolean;
  showNotesAfterUpdate?: boolean;
  paths: Partial<Record<PluginFormat, string>>;
  backupFolder: string;
  preferredFormats: PluginFormat[];
  groupFormats?: Partial<Record<PluginType, PluginFormat[]>>;
  pluginFormats?: Record<string, PluginFormat[]>;
  createDesktopShortcuts?: boolean;
  groupDesktopShortcuts?: Partial<Record<PluginType, boolean>>;
  pluginDesktopShortcuts?: Record<string, boolean>;
  hasGithubToken?: boolean;
  githubToken?: string;
}

export interface BackupEntry {
  name: string;
  path: string;
  size: number;
  modifiedAt: string;
  pluginId?: string;
  pluginName?: string;
  version?: string;
  canRestore?: boolean;
}

export interface BackupList {
  folder: string;
  totalBytes: number;
  entries: BackupEntry[];
}

export interface SetupImportResult {
  state: ManagerState;
  totalInSetup: number;
  missingIds: string[];
}

export interface AppUpdateInfo {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  tag?: string;
  releaseName?: string;
  publishedAt?: string;
  notes?: string;
  url?: string;
  autoInstallSupported?: boolean;
  asset?: {
    name: string;
    url: string;
    size: number;
  };
  checksumAsset?: {
    name: string;
    url: string;
  } | null;
  signatureAsset?: {
    name: string;
    url: string;
  } | null;
  error?: string;
}

export interface ManagerState {
  platform: string;
  arch: string;
  appVersion: string;
  plugins: Plugin[];
  settings: Settings;
  pathOptions?: Partial<Record<PluginFormat, PathOption[]>>;
  defaultPaths?: Partial<Record<PluginFormat, string>>;
  defaultBackupFolder?: string;
  pathWritable?: Partial<Record<PluginFormat | 'backup', boolean>>;
  appUpdate?: AppUpdateInfo | null;
  lastChecked: string | number | null;
  offline: boolean;
  error?: string;
}

export interface Progress {
  id: string;
  phase: string;
  message: string;
  percent?: number;
}

export interface ManagerAPI {
  getState(): Promise<ManagerState>;
  refresh(): Promise<ManagerState>;
  install(options: { id: string; tag: string; formats: PluginFormat[]; overwrite?: boolean }): Promise<ManagerState>;
  installAll?(options?: { overwrite?: boolean; missingOnly?: boolean; type?: PluginType; ids?: string[] }): Promise<ManagerState>;
  manageAll?(): Promise<ManagerState>;
  uninstall(options: { id: string; formats: PluginFormat[]; unmanaged?: boolean }): Promise<ManagerState>;
  uninstallAll?(options?: { unmanaged?: boolean }): Promise<ManagerState>;
  updateAll?(options?: { overwrite?: boolean; type?: PluginType }): Promise<ManagerState>;
  move?(options: { id: string; formats: PluginFormat[]; overwrite?: boolean }): Promise<ManagerState>;
  moveAll?(): Promise<ManagerState>;
  cancelOperation?(): Promise<boolean>;
  listBackups?(): Promise<BackupList>;
  restoreBackup?(name: string): Promise<ManagerState>;
  deleteBackup?(name: string): Promise<BackupList>;
  syncDesktopShortcuts?(): Promise<{ synced: number; removed: number; state: ManagerState }>;
  exportSetup?(): Promise<{ path: string; installedCount: number } | null>;
  importSetup?(): Promise<SetupImportResult | null>;
  installLocalFile?(id: string): Promise<ManagerState | null>;
  setTheme?(theme: 'light' | 'dark' | 'cyberpunk'): Promise<boolean>;
  launchStandalone?(id: string): Promise<{ launched: boolean; path: string }>;
  saveSettings(settings: Partial<Settings>): Promise<ManagerState>;
  chooseDirectory(format: PluginFormat): Promise<string | null>;
  chooseBackupDirectory?(): Promise<string | null>;
  checkAppUpdate?(): Promise<AppUpdateInfo>;
  installAppUpdate?(): Promise<{ success: boolean; launched?: boolean; installerPath?: string }>;
  openExternal(url: string): Promise<void>;
  openFolder?(folder: string): Promise<void>;
  openDataFolder?(): Promise<void>;
  getActivityLog?(): Promise<string[]>;
  clearActivityLog?(): Promise<string[]>;
  clearCache?(): Promise<ManagerState>;
  onProgress(callback: (progress: Progress) => void): () => void;
  onMenuAction?(callback: (action: MenuAction) => void): () => void;
}

declare global {
  interface Window {
    manager?: ManagerAPI;
  }
}
