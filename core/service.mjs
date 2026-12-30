import {access,mkdtemp,mkdir,readdir,readFile,rm,appendFile,lstat,stat,writeFile} from 'node:fs/promises';
import {constants as fsConstants} from 'node:fs';
import path from 'node:path';
import semver from 'semver';
import {readJSON,writeJSON} from './storage.mjs';
import {FORMATS,PLUGIN_TYPES,ARCHIVE_PATTERN,platformFormats,validateCatalog,normalizeReleases,selectAsset,hasCompatibleAssetForFormat} from './releases.mjs';
import {downloadAsset} from './download.mjs';
import {bundleSizeBytes,standardPathOptions,defaultPaths,inspectArchiveFormats,inspectDirectoryFormats} from './installer.mjs';
import {findAppUpdate,downloadAppUpdate,applyAppUpdate} from './updater.mjs';

const FETCH_CONCURRENCY = 6;

export function matchBackupPlugin(catalog, name) {
  const candidates = catalog
    .flatMap(plugin => [plugin.id, ...(plugin.aliases || [])].map(key => ({ key, plugin })))
    .sort((a, b) => b.key.length - a.key.length);
  const matched = candidates.find(({ key }) => name.startsWith(`${key}-`));
  if (!matched) return null;
  const rawVersion = name.slice(matched.key.length + 1);
  return { plugin: matched.plugin, rawVersion };
}

export async function isDirectoryWritable(folderPath) {
  if (typeof folderPath !== 'string' || !folderPath.trim()) return true;
  const resolved = path.resolve(folderPath.trim());
  const exists = await access(resolved, fsConstants.F_OK).then(() => true).catch(() => false);
  if (!exists) {
    const parent = path.dirname(resolved);
    if (parent === resolved) return true;
    return isDirectoryWritable(parent);
  }
  return access(resolved, fsConstants.W_OK).then(() => true).catch(error => !['EACCES', 'EPERM', 'EROFS'].includes(error?.code));
}

async function mapWithConcurrency(items, limit, worker) {
  const queue = items.entries();
  const count = Math.max(1, Math.min(limit, items.length || 1));
  await Promise.all(Array.from({length: count}, async () => {
    for (const [, item] of queue) {
      await worker(item);
    }
  }));
}

export class ManagerService {
  #githubToken = '';
  #activeAbort = null;
  constructor({dataDir,client,installer,platform=process.platform,arch=process.arch,appVersion,bundledCatalog,screenshotBaseUrl=null,tokenCipher=null,desktopShortcuts=null,onProgress=()=>{}}) {
    Object.assign(this,{dataDir,client,installer,platform,arch,appVersion,screenshotBaseUrl,tokenCipher,desktopShortcuts,onProgress});
    this.catalog=validateCatalog(bundledCatalog);this.bundledById=new Map(this.catalog.map(item=>[item.id,item]));this.releases=new Map();this.screenshots=new Map();this.settings=null;this.loaded=false;this.busy=false;
    this.appUpdate=null;
  }
  async cleanupTempDownloads(){
    const tempRoot=path.join(this.dataDir,'downloads');
    const entries=await readdir(tempRoot,{withFileTypes:true}).catch(()=>[]);
    await Promise.allSettled(
      entries
        .filter(entry=>entry.isDirectory() && (entry.name.startsWith('install-') || entry.name.startsWith('update-')))
        .map(entry=>rm(path.join(tempRoot,entry.name),{recursive:true,force:true}))
    );
  }
  #resolveInitialToken(saved){
    if(typeof saved.githubTokenEncrypted==='string'&&saved.githubTokenEncrypted.trim()&&this.tokenCipher?.isAvailable?.()){
      try{return {token:String(this.tokenCipher.decrypt(saved.githubTokenEncrypted)||'').trim(),migratedLegacy:false};}
      catch{return {token:'',migratedLegacy:false};}
    }
    if(typeof saved.githubToken==='string'&&saved.githubToken.trim()){
      return {token:saved.githubToken.trim(),migratedLegacy:Boolean(this.tokenCipher?.isAvailable?.())};
    }
    return {token:'',migratedLegacy:false};
  }
  async #persistSettings(settings,token){
    const hasGroupFormats=Object.keys(settings.groupFormats || {}).length>0;
    const hasPluginFormats=Object.keys(settings.pluginFormats || {}).length>0;
    const hasGroupDesktopShortcuts=Object.keys(settings.groupDesktopShortcuts || {}).length>0;
    const hasPluginDesktopShortcuts=Object.keys(settings.pluginDesktopShortcuts || {}).length>0;
    const diskSettings={
      includePrereleases:settings.includePrereleases,
      autoCheckAppUpdates:settings.autoCheckAppUpdates,
      showNotesAfterUpdate:settings.showNotesAfterUpdate ?? true,
      paths:settings.paths,
      backupFolder:settings.backupFolder,
      preferredFormats:settings.preferredFormats,
      ...(hasGroupFormats ? {groupFormats:settings.groupFormats} : {}),
      ...(hasPluginFormats ? {pluginFormats:settings.pluginFormats} : {}),
      createDesktopShortcuts:Boolean(settings.createDesktopShortcuts),
      ...(hasGroupDesktopShortcuts ? {groupDesktopShortcuts:settings.groupDesktopShortcuts} : {}),
      ...(hasPluginDesktopShortcuts ? {pluginDesktopShortcuts:settings.pluginDesktopShortcuts} : {}),
    };
    if(token){
      if(!this.tokenCipher?.isAvailable?.())throw new Error('Secure credential storage is unavailable on this system.');
      diskSettings.githubTokenEncrypted=this.tokenCipher.encrypt(token);
    }
    await writeJSON(path.join(this.dataDir,'settings.json'),diskSettings);
  }
  #resolveDesiredFormats(plugin, settings){
    const allowed=platformFormats(this.platform);
    const supported=Object.keys(plugin.bundleNames).filter(f=>allowed.includes(f));
    const perPlugin=(settings?.pluginFormats?.[plugin.id] ?? []).filter(f=>supported.includes(f));
    if(perPlugin.length)return perPlugin;
    const pluginType=plugin.type || (plugin.category==='Instrument' ? 'synth' : 'fx');
    const perGroup=(settings?.groupFormats?.[pluginType] ?? []).filter(f=>supported.includes(f));
    if(perGroup.length)return perGroup;
    const preferred=(settings?.preferredFormats ?? []).filter(f=>supported.includes(f));
    if(preferred.length)return preferred;
    if(supported.includes('VST3'))return ['VST3'];
    return supported.slice(0, 1);
  }
  #wantsDesktopShortcut(plugin, settings){
    const override=settings?.pluginDesktopShortcuts?.[plugin.id];
    if(typeof override==='boolean')return override;
    const pluginType=plugin.type || (plugin.category==='Instrument' ? 'synth' : 'fx');
    const groupOverride=settings?.groupDesktopShortcuts?.[pluginType];
    if(typeof groupOverride==='boolean')return groupOverride;
    return Boolean(settings?.createDesktopShortcuts);
  }
  async #syncDesktopShortcut(plugin, installed, {removeIfDisabled=true}={}){
    if((this.platform!=='win32' && this.platform!=='linux') || !this.desktopShortcuts)return;
    const standalone=installed.find(item=>item.format==='Standalone');
    const wants=this.#wantsDesktopShortcut(plugin, this.settings);
    if(standalone && wants){
      await this.desktopShortcuts.ensure({plugin, targetPath:standalone.path})
        .catch(error=>this.log(`${plugin.id}: desktop shortcut skipped (${error.message})`).catch(()=>{}));
      return;
    }
    if(removeIfDisabled){
      await this.desktopShortcuts.remove({plugin, targetPath:standalone?.path || null}).catch(()=>{});
    }
  }
  #normalizeFormatMap(raw, allowedKeys = null){
    if(!raw || typeof raw!=='object' || Array.isArray(raw))return {};
    const cleaned={};
    Object.keys(raw).forEach(entryKey=>{
      if(allowedKeys && !allowedKeys.includes(entryKey))return;
      const list=raw[entryKey];
      if(Array.isArray(list) && list.length){
        cleaned[entryKey]=[...new Set(list.filter(f=>FORMATS.includes(f)))];
      }
    });
    return cleaned;
  }
  async init(){
    if(this.settings)return;
    if(this.initializing)return this.initializing;
    this.initializing=(async()=>{
      const saved=await readJSON(path.join(this.dataDir,'settings.json'),{});
      this.validateSettings(saved);
      this.installer.setPaths(saved.paths || {});
      const defaultBackup=path.join(this.dataDir,'backups');
      const resolvedBackup=typeof saved.backupFolder==='string'&&saved.backupFolder.trim()?saved.backupFolder.trim():defaultBackup;
      if(this.installer.setBackupFolder) this.installer.setBackupFolder(resolvedBackup);
      const {token:resolvedToken,migratedLegacy}=this.#resolveInitialToken(saved);
      this.#githubToken=resolvedToken;
      if(this.client.setToken) this.client.setToken(resolvedToken);
      const defaultFormats=this.platform==='darwin'?['VST3','AU']:['VST3'];
      const savedGroupShortcuts={};
      if(saved.groupDesktopShortcuts && typeof saved.groupDesktopShortcuts==='object' && !Array.isArray(saved.groupDesktopShortcuts)){
        Object.keys(saved.groupDesktopShortcuts).forEach(groupType=>{
          if(PLUGIN_TYPES.includes(groupType) && typeof saved.groupDesktopShortcuts[groupType]==='boolean'){
            savedGroupShortcuts[groupType]=saved.groupDesktopShortcuts[groupType];
          }
        });
      }
      const savedShortcuts={};
      if(saved.pluginDesktopShortcuts && typeof saved.pluginDesktopShortcuts==='object' && !Array.isArray(saved.pluginDesktopShortcuts)){
        Object.keys(saved.pluginDesktopShortcuts).forEach(pluginId=>{
          if(typeof saved.pluginDesktopShortcuts[pluginId]==='boolean')savedShortcuts[pluginId]=saved.pluginDesktopShortcuts[pluginId];
        });
      }
      this.settings={
        includePrereleases:saved.includePrereleases ?? false,
        autoCheckAppUpdates:saved.autoCheckAppUpdates ?? true,
        showNotesAfterUpdate:saved.showNotesAfterUpdate ?? true,
        paths:{...this.installer.paths},
        backupFolder:resolvedBackup,
        preferredFormats:Array.isArray(saved.preferredFormats) ? saved.preferredFormats : defaultFormats,
        groupFormats:this.#normalizeFormatMap(saved.groupFormats, PLUGIN_TYPES),
        pluginFormats:this.#normalizeFormatMap(saved.pluginFormats),
        createDesktopShortcuts:saved.createDesktopShortcuts ?? false,
        groupDesktopShortcuts:savedGroupShortcuts,
        pluginDesktopShortcuts:savedShortcuts,
        hasGithubToken:Boolean(resolvedToken),
      };
      if(migratedLegacy){
        await this.#persistSettings(this.settings,resolvedToken).catch(()=>{});
      }
      await this.cleanupTempDownloads().catch(()=>{});
    })();
    try{return await this.initializing;}finally{this.initializing=null;}
  }
  async getState(){
    await this.init();
    if(!this.loaded)return this.refresh();
    const plugins=await Promise.all(this.catalog.map(async plugin=>{
      const result=this.releases.get(plugin.id);
      const screenshot=this.screenshots.get(plugin.id);
      const screenshotUrl=this.screenshotBaseUrl && screenshot?.version
        ? `${this.screenshotBaseUrl}/${encodeURIComponent(plugin.id)}.png?v=${screenshot.version}`
        : undefined;
      const detected=await this.installer.detect(plugin);
      const installed=await Promise.all(detected.map(async item=>{
        if(item.size!==undefined)return item;
        const size=await bundleSizeBytes(item.path);
        return size>0?{...item,size}:item;
      }));
      const allowedFormats=platformFormats(this.platform);
      return {...plugin,formats:Object.keys(plugin.bundleNames).filter(f=>allowedFormats.includes(f)),
        installed,
        releases:normalizeReleases(result?.data || [],{platform:this.platform,arch:this.arch,repo:plugin.repo,includePrereleases:this.settings.includePrereleases}),
        ...(screenshotUrl ? {screenshotUrl} : {}),
        ...(result?.error ? {error:result.error} : {})};
    }));
    const releaseEntries=[...this.releases.values()];
    const fetched=releaseEntries.map(r=>r.fetchedAt).filter(Boolean);
    const allReleasesStale=releaseEntries.length>0 && releaseEntries.every(r=>r.stale);
    const hasHttpErrorResponse=releaseEntries.some(r=>Number.isInteger(r?.httpStatus)||/GitHub (?:rate limit|rejected|denied|returned \d+)|not found on GitHub/i.test(r?.error||''));
    const appUpdateHttpError=Number.isInteger(this.appUpdate?.httpStatus)||/GitHub (?:rate limit|rejected|denied|returned \d+)/i.test(this.appUpdate?.error||'');
    const offline=allReleasesStale && !hasHttpErrorResponse && !appUpdateHttpError;
    const topLevelError=this.catalogError || (!offline && allReleasesStale ? releaseEntries.find(r=>r.error)?.error : undefined);
    const activeFormats=platformFormats(this.platform);
    const writabilityPairs=await Promise.all([
      ...activeFormats.map(async format=>[format, await isDirectoryWritable(this.settings.paths?.[format])]),
      ['backup', await isDirectoryWritable(this.settings.backupFolder)],
    ]);
    const pathWritable=Object.fromEntries(writabilityPairs);
    return {
      platform:this.platform,
      arch:this.arch,
      appVersion:this.appVersion,
      settings:this.settings,
      plugins,
      pathOptions:standardPathOptions({platform:this.platform}),
      defaultPaths:defaultPaths({platform:this.platform}),
      defaultBackupFolder:path.join(this.dataDir,'backups'),
      pathWritable,
      appUpdate:this.appUpdate,
      lastChecked:fetched.length?new Date(Math.min(...fetched)).toISOString():null,
      offline,
      ...(topLevelError ? {error:topLevelError} : {})
    };
  }
  async refresh(){
    if(this.refreshing)return this.refreshing;
    this.refreshing=this.fetchState();
    try{return await this.refreshing;}finally{this.refreshing=null;}
  }
  async fetchState(){
    await this.init();
    const force=this.loaded;
    try{
      const result=await this.client.catalog({force});
      this.catalog=validateCatalog(result.data).map(entry=>{
        const fallback=this.bundledById.get(entry.id);
        if(!fallback)return entry;
        return {
          ...(fallback.type?{type:fallback.type}:{}),
          ...(fallback.cpuGrade!==undefined?{cpuGrade:fallback.cpuGrade}:{}),
          ...(fallback.cpuPercent!==undefined?{cpuPercent:fallback.cpuPercent}:{}),
          ...(fallback.installSize!==undefined?{installSize:fallback.installSize}:{}),
          ...entry,
          bundleNames:{...fallback.bundleNames,...entry.bundleNames},
        };
      });
      this.catalogError=result.stale && result.error && (Number.isInteger(result.httpStatus) || /GitHub/i.test(result.error)) ? result.error : null;
    }catch(error){this.catalogError=`Using the bundled plugin list. ${error.message}`;}
    await Promise.all([
      mapWithConcurrency(this.catalog,FETCH_CONCURRENCY,async plugin=>{
        try{this.releases.set(plugin.id,await this.client.releases(plugin.repo,{force}));}
        catch(error){
          this.releases.set(plugin.id,{
            ...this.releases.get(plugin.id),
            data:this.releases.get(plugin.id)?.data || [],
            stale:true,
            error:error.message,
            ...(Number.isInteger(error?.httpStatus)?{httpStatus:error.httpStatus}:{})
          });
        }
        if(typeof this.client.screenshot==='function'){
          try{
            const shot=await this.client.screenshot(plugin.repo,plugin.screenshotPath,{force,includeData:false});
            this.screenshots.set(plugin.id,shot);
          }catch{}
        }
      }),
      ...(this.settings.autoCheckAppUpdates ? [this.checkAppUpdate({force}).catch(()=>{})] : []),
    ]);
    this.loaded=true;
    if(!force && this.platform==='win32' && typeof this.desktopShortcuts?.upgradeExisting==='function'){
      await Promise.all(this.catalog.map(async plugin=>{
        const detected=await this.installer.detect(plugin).catch(()=>[]);
        const standalone=detected.find(item=>item.format==='Standalone');
        if(standalone){
          await this.desktopShortcuts.upgradeExisting({plugin, targetPath:standalone.path}).catch(()=>{});
        }
      }));
    }
    return this.getState();
  }
  async checkAppUpdate({force=false}={}){
    await this.init();
    try{
      const result=await this.client.appReleases({force});
      this.appUpdate=findAppUpdate({
        currentVersion:this.appVersion,
        platform:this.platform,
        arch:this.arch,
        releases:result?.data || [],
        includePrereleases:this.settings.includePrereleases
      });
      return this.appUpdate;
    }catch(error){
      this.appUpdate={available:false,currentVersion:this.appVersion,latestVersion:this.appVersion,error:error.message,...(Number.isInteger(error?.httpStatus)?{httpStatus:error.httpStatus}:{})};
      return this.appUpdate;
    }
  }
  async installAppUpdate(){
    await this.init();
    if(this.busy)throw new Error('Another plugin operation is running. Wait for it to finish.');
    if(!this.appUpdate?.available || !this.appUpdate.asset){
      await this.checkAppUpdate({force:true});
    }
    if(!this.appUpdate?.available || !this.appUpdate.asset){
      throw new Error('No OpenVST Manager update is available.');
    }
    return this.operate('manager-update',async()=>{
      const tempRoot=path.join(this.dataDir,'downloads');await mkdir(tempRoot,{recursive:true});
      const temporary=await mkdtemp(path.join(tempRoot,'update-'));
      try{
        this.progress('manager-update','downloading-update',`Downloading OpenVST Manager v${this.appUpdate.latestVersion}`,0);
        const installerPath=await downloadAppUpdate({
          asset:this.appUpdate.asset,
          checksumAsset:this.appUpdate.checksumAsset,
          signatureAsset:this.appUpdate.signatureAsset,
          tempDir:temporary,
          appVersion:this.appVersion,
          onProgress:percent=>this.progress('manager-update','downloading-update',`Downloading OpenVST Manager v${this.appUpdate.latestVersion}`,percent),
          fetchImpl:this.client.fetch
        });
        this.progress('manager-update','installing-update','Launching OpenVST Manager update installer',100);
        const launched=applyAppUpdate({installerPath,platform:this.platform});
        return {success:true,launched,installerPath};
      }catch(error){
        await rm(temporary,{recursive:true,force:true}).catch(()=>{});
        throw error;
      }
    });
  }
  validateSettings(patch){
    if(!patch || typeof patch!=='object' || Array.isArray(patch))throw new Error('Invalid settings.');
    if(patch.includePrereleases!==undefined && typeof patch.includePrereleases!=='boolean')throw new Error('Prerelease setting must be boolean.');
    if(patch.autoCheckAppUpdates!==undefined && typeof patch.autoCheckAppUpdates!=='boolean')throw new Error('Auto check app updates setting must be boolean.');
    if(patch.showNotesAfterUpdate!==undefined && typeof patch.showNotesAfterUpdate!=='boolean')throw new Error('Show release notes after updates setting must be boolean.');
    if(patch.backupFolder!==undefined && (typeof patch.backupFolder!=='string'||patch.backupFolder.includes('\0')||(patch.backupFolder.trim() && !path.isAbsolute(patch.backupFolder.trim()))))throw new Error('Choose an absolute backup folder.');
    if(patch.githubToken!==undefined && typeof patch.githubToken!=='string')throw new Error('GitHub token must be a string.');
    if(patch.preferredFormats!==undefined){
      if(!Array.isArray(patch.preferredFormats) || !patch.preferredFormats.length || patch.preferredFormats.some(f=>!FORMATS.includes(f)))throw new Error('Invalid preferred formats.');
    }
    if(patch.groupFormats!==undefined){
      if(!patch.groupFormats || typeof patch.groupFormats!=='object' || Array.isArray(patch.groupFormats))throw new Error('Invalid per-group formats.');
      Object.keys(patch.groupFormats).forEach(groupType=>{
        if(!PLUGIN_TYPES.includes(groupType))throw new Error('Invalid per-group formats.');
        const value=patch.groupFormats[groupType];
        if(value===null)return;
        if(!Array.isArray(value) || value.some(f=>!FORMATS.includes(f)) || new Set(value).size!==value.length)throw new Error('Invalid per-group formats.');
      });
    }
    if(patch.pluginFormats!==undefined){
      if(!patch.pluginFormats || typeof patch.pluginFormats!=='object' || Array.isArray(patch.pluginFormats))throw new Error('Invalid per-plugin formats.');
      Object.keys(patch.pluginFormats).forEach(pluginId=>{
        if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(pluginId) || pluginId.includes('..'))throw new Error('Invalid per-plugin formats.');
        const value=patch.pluginFormats[pluginId];
        if(value===null)return;
        if(!Array.isArray(value) || value.some(f=>!FORMATS.includes(f)) || new Set(value).size!==value.length)throw new Error('Invalid per-plugin formats.');
      });
    }
    if(patch.createDesktopShortcuts!==undefined && typeof patch.createDesktopShortcuts!=='boolean')throw new Error('Desktop shortcuts setting must be boolean.');
    if(patch.groupDesktopShortcuts!==undefined){
      if(!patch.groupDesktopShortcuts || typeof patch.groupDesktopShortcuts!=='object' || Array.isArray(patch.groupDesktopShortcuts))throw new Error('Invalid per-group desktop shortcuts.');
      Object.keys(patch.groupDesktopShortcuts).forEach(groupType=>{
        if(!PLUGIN_TYPES.includes(groupType))throw new Error('Invalid per-group desktop shortcuts.');
        const value=patch.groupDesktopShortcuts[groupType];
        if(value!==null && typeof value!=='boolean')throw new Error('Invalid per-group desktop shortcuts.');
      });
    }
    if(patch.pluginDesktopShortcuts!==undefined){
      if(!patch.pluginDesktopShortcuts || typeof patch.pluginDesktopShortcuts!=='object' || Array.isArray(patch.pluginDesktopShortcuts))throw new Error('Invalid per-plugin desktop shortcuts.');
      Object.keys(patch.pluginDesktopShortcuts).forEach(pluginId=>{
        if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(pluginId) || pluginId.includes('..'))throw new Error('Invalid per-plugin desktop shortcuts.');
        const value=patch.pluginDesktopShortcuts[pluginId];
        if(value!==null && typeof value!=='boolean')throw new Error('Invalid per-plugin desktop shortcuts.');
      });
    }
    if(patch.paths!==undefined){
      if(!patch.paths || typeof patch.paths!=='object' || Array.isArray(patch.paths))throw new Error('Invalid plugin folders.');
      Object.keys(patch.paths).forEach(format=>{
        const folder=patch.paths[format];
        if(!FORMATS.includes(format)||typeof folder!=='string'||!folder.trim()||!path.isAbsolute(folder.trim())||folder.includes('\0'))throw new Error('Choose an absolute plugin folder.');
      });
    }
  }
  async saveSettings(patch){
    if(this.busy)throw new Error('Wait for the current installation to finish before changing folders.');
    await this.init();this.validateSettings(patch);
    const trimmedPaths={};
    Object.keys(patch.paths ?? {}).forEach(format=>{trimmedPaths[format]=patch.paths[format].trim();});
    const defaultBackup=path.join(this.dataDir,'backups');
    const nextBackupFolder=patch.backupFolder!==undefined?(patch.backupFolder.trim()||defaultBackup):this.settings.backupFolder;
    const nextToken=patch.githubToken!==undefined?patch.githubToken.trim():this.#githubToken;
    const normalizedGroupFormats=this.#normalizeFormatMap(patch.groupFormats, PLUGIN_TYPES);
    const nextGroupFormats=patch.groupFormats!==undefined ? normalizedGroupFormats : this.settings.groupFormats;
    const normalizedPatchFormats=this.#normalizeFormatMap(patch.pluginFormats);
    const nextPluginFormats=patch.pluginFormats!==undefined ? normalizedPatchFormats : this.settings.pluginFormats;
    const cleanedGroupShortcuts={};
    if(patch.groupDesktopShortcuts && typeof patch.groupDesktopShortcuts==='object' && !Array.isArray(patch.groupDesktopShortcuts)){
      Object.keys(patch.groupDesktopShortcuts).forEach(groupType=>{
        if(PLUGIN_TYPES.includes(groupType) && typeof patch.groupDesktopShortcuts[groupType]==='boolean'){
          cleanedGroupShortcuts[groupType]=patch.groupDesktopShortcuts[groupType];
        }
      });
    }
    const nextGroupShortcuts=patch.groupDesktopShortcuts!==undefined ? cleanedGroupShortcuts : this.settings.groupDesktopShortcuts;
    const cleanedPatchShortcuts={};
    if(patch.pluginDesktopShortcuts && typeof patch.pluginDesktopShortcuts==='object' && !Array.isArray(patch.pluginDesktopShortcuts)){
      Object.keys(patch.pluginDesktopShortcuts).forEach(pluginId=>{
        if(typeof patch.pluginDesktopShortcuts[pluginId]==='boolean')cleanedPatchShortcuts[pluginId]=patch.pluginDesktopShortcuts[pluginId];
      });
    }
    const nextPluginShortcuts=patch.pluginDesktopShortcuts!==undefined ? cleanedPatchShortcuts : this.settings.pluginDesktopShortcuts;
    const previousSettings=this.settings;
    const next={
      includePrereleases:patch.includePrereleases ?? this.settings.includePrereleases,
      autoCheckAppUpdates:patch.autoCheckAppUpdates ?? this.settings.autoCheckAppUpdates,
      showNotesAfterUpdate:patch.showNotesAfterUpdate ?? this.settings.showNotesAfterUpdate ?? true,
      paths:{...this.settings.paths,...trimmedPaths},
      backupFolder:nextBackupFolder,
      preferredFormats:patch.preferredFormats ?? this.settings.preferredFormats,
      groupFormats:nextGroupFormats,
      pluginFormats:nextPluginFormats,
      createDesktopShortcuts:patch.createDesktopShortcuts ?? this.settings.createDesktopShortcuts,
      groupDesktopShortcuts:nextGroupShortcuts,
      pluginDesktopShortcuts:nextPluginShortcuts,
      hasGithubToken:Boolean(nextToken),
    };
    this.installer.setPaths(next.paths);
    if(this.installer.setBackupFolder) this.installer.setBackupFolder(next.backupFolder);
    if(this.client.setToken) this.client.setToken(nextToken);
    try{await this.#persistSettings(next,nextToken);}
    catch(error){
      this.installer.setPaths(this.settings.paths);
      if(this.installer.setBackupFolder) this.installer.setBackupFolder(this.settings.backupFolder);
      if(this.client.setToken) this.client.setToken(this.#githubToken);
      throw error;
    }
    const tokenChanged=nextToken!==this.#githubToken;
    const enabledAutoCheck=!this.settings.autoCheckAppUpdates && next.autoCheckAppUpdates;
    const prereleaseChanged=next.includePrereleases!==this.settings.includePrereleases;
    this.#githubToken=nextToken;
    this.settings=next;
    const shortcutsSettingTouched=patch.createDesktopShortcuts!==undefined
      || patch.groupDesktopShortcuts!==undefined
      || patch.pluginDesktopShortcuts!==undefined
      || patch.preferredFormats!==undefined
      || patch.groupFormats!==undefined
      || patch.pluginFormats!==undefined;
    if((this.platform==='win32' || this.platform==='linux') && this.desktopShortcuts && shortcutsSettingTouched){
      await Promise.all(this.catalog.map(async plugin=>{
        const detected=await this.installer.detect(plugin);
        const standalone=detected.find(item=>item.format==='Standalone');
        const hasStandalone=Boolean(standalone);
        const pluginType=plugin.type || (plugin.category==='Instrument' ? 'synth' : 'fx');
        const prevActive=this.#wantsDesktopShortcut(plugin, previousSettings)
          && (this.#resolveDesiredFormats(plugin, previousSettings).includes('Standalone') || hasStandalone);
        const nextActive=this.#wantsDesktopShortcut(plugin, next)
          && (this.#resolveDesiredFormats(plugin, next).includes('Standalone') || hasStandalone);
        const explicitlyEnabled=patch.createDesktopShortcuts===true
          || patch.groupDesktopShortcuts?.[pluginType]===true
          || patch.pluginDesktopShortcuts?.[plugin.id]===true;
        const explicitlyDisabled=patch.createDesktopShortcuts===false
          || patch.groupDesktopShortcuts?.[pluginType]===false
          || patch.pluginDesktopShortcuts?.[plugin.id]===false;
        if(nextActive && standalone && (!prevActive || explicitlyEnabled)){
          await this.desktopShortcuts.ensure({plugin, targetPath:standalone.path})
            .catch(error=>this.log(`${plugin.id}: desktop shortcut skipped (${error.message})`).catch(()=>{}));
          return;
        }
        if(!nextActive && (prevActive || (explicitlyDisabled && hasStandalone))){
          await this.desktopShortcuts.remove({plugin, targetPath:standalone?.path || null}).catch(()=>{});
        }
      }));
    }
    if(this.loaded && tokenChanged){
      return this.refresh();
    }
    if(this.loaded && (enabledAutoCheck || (prereleaseChanged && next.autoCheckAppUpdates))){
      await this.checkAppUpdate({force:false}).catch(()=>{});
    }
    return this.getState();
  }
  async getActivityLog(limit=100){
    const file=path.join(this.dataDir,'activity.log');
    const text=await readFile(file,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});
    const lines=text.split(/\r?\n/).filter(Boolean);
    return lines.slice(-Math.max(1,limit)).reverse();
  }
  async clearActivityLog(){
    const file=path.join(this.dataDir,'activity.log');
    await rm(file,{force:true});
    return [];
  }
  async clearCache(){
    if(this.busy)throw new Error('Another plugin operation is running. Wait for it to finish.');
    const cacheDir=this.client?.cacheDir;
    if(cacheDir)await rm(cacheDir,{recursive:true,force:true}).catch(()=>{});
    this.releases.clear();
    this.screenshots.clear();
    this.loaded=false;
    return this.refresh();
  }
  selection({id,formats}){
    const plugin=this.catalog.find(p=>p.id===id);
    if(!plugin)throw new Error('Unknown plugin.');
    const allowed=platformFormats(this.platform);
    if(!Array.isArray(formats)||!formats.length||formats.length>FORMATS.length||new Set(formats).size!==formats.length||formats.some(f=>!plugin.bundleNames[f]||!allowed.includes(f)))throw new Error('Choose a supported plugin format.');
    return plugin;
  }
  async log(message){
    const file=path.join(this.dataDir,'activity.log');await mkdir(this.dataDir,{recursive:true});
    const size=await stat(file).then(s=>s.size).catch(()=>0);
    if(size>256*1024){
      const tail=await readFile(file).then(buf=>{
        const slice=buf.subarray(Math.max(0,buf.length-128*1024));
        const nl=slice.indexOf(0x0a);
        return nl>=0?slice.subarray(nl+1):slice;
      }).catch(()=>Buffer.alloc(0));
      await writeFile(file,tail,{mode:0o600});
    }
    await appendFile(file,`${new Date().toISOString()} ${message}\n`,{mode:0o600});
  }
  cancelOperation(){
    if(!this.#activeAbort)return false;
    this.#activeAbort.abort();
    return true;
  }
  async listBackups(){
    await this.init();
    const folder=this.settings.backupFolder || path.join(this.dataDir,'backups');
    const dirEntries=await readdir(folder,{withFileTypes:true}).catch(()=>[]);
    const items=await Promise.all(dirEntries.filter(entry=>!entry.isSymbolicLink()).map(async entry=>{
      const fullPath=path.join(folder,entry.name);
      const info=await lstat(fullPath).catch(()=>null);
      if(!info || info.isSymbolicLink())return null;
      const size=await bundleSizeBytes(fullPath);
      const matched=info.isDirectory() && matchBackupPlugin(this.catalog, entry.name);
      return {
        name:entry.name,
        path:fullPath,
        size,
        modifiedAt:info.mtime.toISOString(),
        ...(matched ? {pluginId:matched.plugin.id,pluginName:matched.plugin.name,version:matched.rawVersion,canRestore:true} : {canRestore:false}),
      };
    }));
    const entries=items.filter(Boolean).sort((a,b)=>Date.parse(b.modifiedAt)-Date.parse(a.modifiedAt));
    const totalBytes=entries.reduce((sum,item)=>sum+item.size,0);
    return {folder,totalBytes,entries};
  }
  async restoreBackup(name){
    await this.getState();
    if(typeof name!=='string'||!name.trim()||name.includes('/')||name.includes('\\')||name.includes('..')||/[\x00-\x1f]/.test(name)){
      throw new Error('Invalid backup name.');
    }
    const folder=path.resolve(this.settings.backupFolder || path.join(this.dataDir,'backups'));
    const target=path.resolve(folder,name);
    if(path.dirname(target)!==folder)throw new Error('Invalid backup path.');
    const info=await lstat(target).catch(()=>null);
    if(!info || info.isSymbolicLink() || !info.isDirectory())throw new Error('Backup folder not found.');
    const matched=matchBackupPlugin(this.catalog, name);
    if(!matched)throw new Error('Backup does not match any plugin in the catalog.');
    const inspected=await inspectDirectoryFormats(target, matched.plugin, this.platform);
    if(!inspected.formats.length)throw new Error(`Backup does not contain a compatible ${matched.plugin.name} bundle.`);
    const validSuffix=semver.valid(matched.rawVersion);
    const resolvedVersion=inspected.version || (validSuffix && matched.rawVersion) || 'restored';
    return this.operate(matched.plugin.id, async()=>{
      this.progress(matched.plugin.id,'installing',`Restoring ${matched.plugin.name} (${resolvedVersion})`,40);
      const detected=await this.installer.install({
        plugin:matched.plugin,
        tag:resolvedVersion,
        sourceDir:target,
        formats:inspected.formats,
        overwrite:true,
      });
      if(inspected.formats.includes('Standalone')){
        await this.#syncDesktopShortcut(matched.plugin, detected, {removeIfDisabled:true});
      }
    });
  }
  async syncDesktopShortcuts(){
    await this.getState();
    if((this.platform!=='win32' && this.platform!=='linux') || !this.desktopShortcuts){
      return {synced:0,removed:0,state:await this.getState()};
    }
    const results=await Promise.all(this.catalog.map(async plugin=>{
      const detected=await this.installer.detect(plugin).catch(()=>[]);
      const standalone=detected.find(item=>item.format==='Standalone');
      const wants=this.#wantsDesktopShortcut(plugin, this.settings);
      if(standalone && wants){
        const ok=await this.desktopShortcuts.ensure({plugin, targetPath:standalone.path}).then(()=>true).catch(error=>{
          this.log(`${plugin.id}: desktop shortcut skipped (${error.message})`).catch(()=>{});
          return false;
        });
        return ok ? 'synced' : 'none';
      }
      if(!wants){
        const removed=await this.desktopShortcuts.remove({plugin, targetPath:standalone?.path || null}).catch(()=>false);
        return removed ? 'removed' : 'none';
      }
      return 'none';
    }));
    const synced=results.filter(item=>item==='synced').length;
    const removed=results.filter(item=>item==='removed').length;
    await this.log(`shortcuts: synced ${synced}, removed ${removed}`).catch(()=>{});
    return {synced,removed,state:await this.getState()};
  }
  async exportSetup(){
    const state=await this.getState();
    return {
      schema:'openvst-manager-setup/v1',
      exportedAt:new Date().toISOString(),
      appVersion:this.appVersion,
      settings:{
        includePrereleases:Boolean(this.settings.includePrereleases),
        showNotesAfterUpdate:this.settings.showNotesAfterUpdate ?? true,
        preferredFormats:[...this.settings.preferredFormats],
        groupFormats:{...(this.settings.groupFormats || {})},
        pluginFormats:{...(this.settings.pluginFormats || {})},
        createDesktopShortcuts:Boolean(this.settings.createDesktopShortcuts),
        groupDesktopShortcuts:{...(this.settings.groupDesktopShortcuts || {})},
        pluginDesktopShortcuts:{...(this.settings.pluginDesktopShortcuts || {})},
      },
      installed:state.plugins
        .filter(plugin=>plugin.installed.length>0)
        .map(plugin=>({id:plugin.id,formats:[...new Set(plugin.installed.map(item=>item.format))]})),
    };
  }
  async importSetup(raw){
    if(!raw || typeof raw!=='object' || raw.schema!=='openvst-manager-setup/v1' || !raw.settings || typeof raw.settings!=='object'){
      throw new Error('Choose a valid OpenVST Manager setup file (openvst-manager-setup/v1).');
    }
    await this.getState();
    const allowed=platformFormats(this.platform);
    const defaultFormats=this.platform==='darwin' ? ['VST3','AU'] : ['VST3'];
    const rawPreferred=Array.isArray(raw.settings.preferredFormats) ? raw.settings.preferredFormats : [];
    const filteredPreferred=[...new Set(rawPreferred.filter(f=>allowed.includes(f)))];
    const preferredFormats=filteredPreferred.length ? filteredPreferred : defaultFormats;
    const rawGroupFormats=this.#normalizeFormatMap(raw.settings.groupFormats, PLUGIN_TYPES);
    const groupFormats={};
    Object.keys(rawGroupFormats).forEach(groupType=>{
      const kept=rawGroupFormats[groupType].filter(f=>allowed.includes(f));
      if(kept.length)groupFormats[groupType]=kept;
    });
    const rawPluginFormats=this.#normalizeFormatMap(raw.settings.pluginFormats);
    const pluginFormats={};
    Object.keys(rawPluginFormats).forEach(pluginId=>{
      if(!this.bundledById.has(pluginId) && !this.catalog.some(p=>p.id===pluginId))return;
      const kept=rawPluginFormats[pluginId].filter(f=>allowed.includes(f));
      if(kept.length)pluginFormats[pluginId]=kept;
    });
    const groupDesktopShortcuts={};
    const rawGroupShortcuts=raw.settings.groupDesktopShortcuts;
    if(rawGroupShortcuts && typeof rawGroupShortcuts==='object' && !Array.isArray(rawGroupShortcuts)){
      Object.keys(rawGroupShortcuts).forEach(groupType=>{
        if(PLUGIN_TYPES.includes(groupType) && typeof rawGroupShortcuts[groupType]==='boolean'){
          groupDesktopShortcuts[groupType]=rawGroupShortcuts[groupType];
        }
      });
    }
    const pluginDesktopShortcuts={};
    const rawPluginShortcuts=raw.settings.pluginDesktopShortcuts;
    if(rawPluginShortcuts && typeof rawPluginShortcuts==='object' && !Array.isArray(rawPluginShortcuts)){
      Object.keys(rawPluginShortcuts).forEach(pluginId=>{
        if(typeof rawPluginShortcuts[pluginId]==='boolean' && this.catalog.some(p=>p.id===pluginId)){
          pluginDesktopShortcuts[pluginId]=rawPluginShortcuts[pluginId];
        }
      });
    }
    const patch={
      ...(typeof raw.settings.includePrereleases==='boolean' ? {includePrereleases:raw.settings.includePrereleases} : {}),
      ...(typeof raw.settings.showNotesAfterUpdate==='boolean' ? {showNotesAfterUpdate:raw.settings.showNotesAfterUpdate} : {}),
      preferredFormats,
      groupFormats,
      pluginFormats,
      ...(typeof raw.settings.createDesktopShortcuts==='boolean' ? {createDesktopShortcuts:raw.settings.createDesktopShortcuts} : {}),
      groupDesktopShortcuts,
      pluginDesktopShortcuts,
    };
    const nextState=await this.saveSettings(patch);
    const installedList=Array.isArray(raw.installed) ? raw.installed : [];
    const catalogIds=new Set(nextState.plugins.map(p=>p.id));
    const knownIds=[...new Set(installedList.map(item=>item?.id).filter(id=>typeof id==='string' && catalogIds.has(id)))];
    const currentlyInstalledIds=new Set(nextState.plugins.filter(p=>p.installed.length>0).map(p=>p.id));
    const missingIds=knownIds.filter(id=>!currentlyInstalledIds.has(id));
    return {state:nextState,totalInSetup:knownIds.length,missingIds};
  }
  async deleteBackup(name){
    await this.init();
    if(typeof name!=='string'||!name.trim()||name.includes('/')||name.includes('\\')||name.includes('..')||/[\x00-\x1f]/.test(name)){
      throw new Error('Invalid backup name.');
    }
    const folder=path.resolve(this.settings.backupFolder || path.join(this.dataDir,'backups'));
    const target=path.resolve(folder,name);
    if(path.dirname(target)!==folder)throw new Error('Invalid backup path.');
    const info=await lstat(target).catch(()=>null);
    if(!info || info.isSymbolicLink())throw new Error('Backup not found.');
    await rm(target,{recursive:true,force:true});
    return this.listBackups();
  }
  async resolveLaunchTarget(id){
    await this.getState();
    const plugin=this.catalog.find(p=>p.id===id);
    if(!plugin)throw new Error('Unknown plugin.');
    const detected=await this.installer.detect(plugin);
    const standalone=detected.find(item=>item.format==='Standalone');
    if(!standalone)throw new Error(`${plugin.name} Standalone is not installed.`);
    const info=await lstat(standalone.path).catch(()=>null);
    if(!info || info.isSymbolicLink())throw new Error(`${plugin.name} Standalone could not be found on disk.`);
    return {plugin,path:standalone.path};
  }
  progress(id,phase,message,percent){this.onProgress({id,phase,message,...(percent===undefined?{}:{percent})});}
  async operate(id,action){
    if(this.busy)throw new Error('Another plugin operation is running. Wait for it to finish.');
    this.busy=true;
    const controller=new AbortController();
    this.#activeAbort=controller;
    try{await action(controller.signal);this.progress(id,'complete','Complete',100);await this.log(`${id}: complete`).catch(()=>{});}
    catch(error){
      const cancelled=controller.signal.aborted || error?.name==='AbortError' || error?.code==='ABORT_ERR';
      const locked=['EACCES','EPERM','EBUSY'].includes(error?.code);
      const failureMessage=locked
        ? 'Cannot change the plugin files. Close your DAW and choose a writable folder in Settings, then try again.'
        : error.message;
      const message=cancelled ? 'Operation cancelled.' : failureMessage;
      this.progress(id,cancelled?'cancelled':'error',message);
      await this.log(`${id}: ${message}`).catch(()=>{});
      throw new Error(message,{cause:error});
    }finally{this.#activeAbort=null;this.busy=false;}
    return this.getState();
  }
  async #installReleaseGroups({ plugin, release, groups, overwrite, progressId, phase, statusText, basePercent = 0, spanPercent = 100, signal = null }) {
    const tempRoot = path.join(this.dataDir, 'downloads');
    await mkdir(tempRoot, { recursive: true });
    const temporary = await mkdtemp(path.join(tempRoot, 'install-'));
    try {
      for (const [index, { asset, formats }] of [...groups.values()].entries()) {
        if (signal?.aborted) throw Object.assign(new Error('Operation cancelled.'), { name: 'AbortError', code: 'ABORT_ERR' });
        const extMatch = asset.name.match(/\.(?:tar\.gz|tgz|zip)$/i);
        const archiveSuffix = extMatch ? extMatch[0].toLowerCase() : '.zip';
        const archivePath = path.join(temporary, `${index}${archiveSuffix}`);
        this.progress(progressId, phase === 'updating' ? 'downloading' : 'downloading', statusText.downloading, basePercent);
        await downloadAsset({
          asset,
          repo: plugin.repo,
          destination: archivePath,
          appVersion: this.appVersion,
          signal,
          onProgress: percent => this.progress(progressId, 'downloading', statusText.downloading, Math.round(basePercent + (percent * spanPercent) / 100)),
        });
        if (signal?.aborted) throw Object.assign(new Error('Operation cancelled.'), { name: 'AbortError', code: 'ABORT_ERR' });
        this.progress(progressId, 'installing', statusText.installing, Math.min(99, Math.round(basePercent + spanPercent * 0.9)));
        const detected=await this.installer.install({
          plugin,
          tag: release.tag,
          archivePath,
          formats,
          digest: asset.digest,
          overwrite: Boolean(overwrite),
        });
        if(formats.includes('Standalone')){
          await this.#syncDesktopShortcut(plugin, detected, {removeIfDisabled:true});
        }
      }
    } finally {
      await rm(temporary, { recursive: true, force: true }).catch(() => {});
    }
  }
  #groupReleaseAssets(release, formats) {
    const groups = new Map();
    for (const format of formats) {
      const asset = selectAsset(release, format);
      const group = groups.get(asset.url) || { asset, formats: [] };
      group.formats.push(format);
      groups.set(asset.url, group);
    }
    return groups;
  }
  async install(request){
    await this.getState();
    const plugin=this.selection(request);
    const releases=normalizeReleases(this.releases.get(plugin.id)?.data || [],{platform:this.platform,arch:this.arch,repo:plugin.repo,includePrereleases:this.settings.includePrereleases});
    const release=releases.find(r=>r.tag===request.tag);
    if(!release)throw new Error('This release is unavailable. Refresh the library and choose a version.');
    const groups=this.#groupReleaseAssets(release, request.formats);
    return this.operate(plugin.id,async signal=>{
      await this.#installReleaseGroups({
        plugin,
        release,
        groups,
        overwrite: Boolean(request.overwrite),
        progressId: plugin.id,
        phase: 'installing',
        statusText: { downloading: 'Downloading from GitHub', installing: 'Verifying and installing' },
        signal,
      });
    });
  }
  async installLocal({ id, archivePath, formats = null, tag = null, overwrite = true }){
    await this.getState();
    const plugin=this.catalog.find(p=>p.id===id);
    if(!plugin)throw new Error('Unknown plugin.');
    if(typeof archivePath!=='string'||!archivePath.trim()||!path.isAbsolute(archivePath)||archivePath.includes('\0')||!ARCHIVE_PATTERN.test(archivePath)){
      throw new Error('Choose a local .zip or .tar.gz plugin archive.');
    }
    const resolvedArchive=path.resolve(archivePath);
    const inspected=await inspectArchiveFormats(resolvedArchive, plugin, this.platform);
    const candidateFormats=Array.isArray(formats) && formats.length ? formats : inspected.formats;
    const requested=candidateFormats.filter(f=>inspected.formats.includes(f));
    if(!requested.length)throw new Error(`Archive does not contain a compatible ${plugin.name} bundle for this system.`);
    const filenameVerMatch=path.basename(resolvedArchive).match(/v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
    const filenameVer=filenameVerMatch ? `v${filenameVerMatch[1]}` : null;
    const resolvedTag=(typeof tag==='string' && tag.trim()) || inspected.version || filenameVer || 'local';
    return this.operate(plugin.id,async()=>{
      this.progress(plugin.id,'installing',`Installing ${plugin.name} from local archive`,40);
      const detected=await this.installer.install({
        plugin,
        tag:resolvedTag,
        archivePath:resolvedArchive,
        formats:requested,
        overwrite:Boolean(overwrite),
        skipDigest:true,
      });
      if(requested.includes('Standalone')){
        await this.#syncDesktopShortcut(plugin, detected, {removeIfDisabled:true});
      }
    });
  }
  async move(request){
    await this.getState();const plugin=this.selection(request);
    return this.operate(plugin.id,async()=>{
      this.progress(plugin.id,'moving','Moving to new folder');
      const detected=await this.installer.move({plugin,formats:request.formats,overwrite:Boolean(request.overwrite)});
      if(request.formats.includes('Standalone')){
        await this.#syncDesktopShortcut(plugin, detected, {removeIfDisabled:true});
      }
    });
  }
  async moveAll(){
    await this.getState();
    const plugins=this.catalog;
    return this.operate('all',async()=>{
      this.progress('all','moving','Moving installed plugins to current folder',0);
      const failures=[];
      for(const [index,plugin] of plugins.entries()){
        const installed=await this.installer.detect(plugin);
        const formats=installed.filter(i=>i.managed).map(item=>item.format);
        if(formats.length){
          try{
            const detected=await this.installer.move({plugin,formats,overwrite:true});
            if(formats.includes('Standalone')){
              await this.#syncDesktopShortcut(plugin, detected, {removeIfDisabled:true});
            }
          }catch(error){
            failures.push(`${plugin.name}: ${error.message}`);
            await this.log(`moveAll (${plugin.id}): ${error.message}`).catch(()=>{});
          }
        }
        this.progress('all','moving','Moving installed plugins to current folder',Math.round(((index+1)/plugins.length)*100));
      }
      if(failures.length){
        throw new Error(`Could not move ${failures.length} plugin${failures.length===1?'':'s'}: ${failures.slice(0,2).join('; ')}`);
      }
    });
  }
  async uninstall(request){
    await this.getState();const plugin=this.selection(request);
    return this.operate(plugin.id,async()=>{
      this.progress(plugin.id,'removing','Removing files');
      await this.installer.uninstall({plugin,formats:request.formats,unmanaged:Boolean(request.unmanaged)});
      if((this.platform==='win32' || this.platform==='linux') && this.desktopShortcuts && request.formats.includes('Standalone')){
        await this.desktopShortcuts.remove({plugin}).catch(()=>{});
      }
    });
  }
  async installAll(options = {}){
    await this.getState();
    const filterType = options.type && PLUGIN_TYPES.includes(options.type) ? options.type : null;
    const hasFilterIds = Array.isArray(options.ids) && options.ids.length > 0;
    const filterIds = hasFilterIds && new Set(options.ids);
    const plugins = this.catalog.filter(plugin => {
      if (filterIds && !filterIds.has(plugin.id)) return false;
      if (!filterType) return true;
      const pluginType = plugin.type || (plugin.category === 'Instrument' ? 'synth' : 'fx');
      return pluginType === filterType;
    });
    const typeLabel = filterType ? { drum: 'Drum', synth: 'Synth', fx: 'FX' }[filterType] : 'all';
    const groupTitle = filterIds ? 'selected' : typeLabel;
    return this.operate('all', async signal => {
      const candidates = [];
      for (const plugin of plugins) {
        const installed = await this.installer.detect(plugin);
        if (installed.length > 0 && !options.overwrite && !options.missingOnly) continue;
        const releases = normalizeReleases(this.releases.get(plugin.id)?.data || [], {
          platform: this.platform, arch: this.arch, repo: plugin.repo, includePrereleases: this.settings.includePrereleases,
        });
        const release = releases.find(r => r.assets.some(a => a.compatible));
        if (!release) continue;
        const resolvedDesired = this.#resolveDesiredFormats(plugin, this.settings);
        const desired = resolvedDesired.filter(f => hasCompatibleAssetForFormat(release, f));
        const installedSet = new Set(installed.map(i => i.format));
        const missingDesired = desired.filter(f => !installedSet.has(f));
        const mergedDesired = [...new Set([...installedSet, ...desired])];
        const installFormats = installed.length > 0 ? mergedDesired : desired;
        const missingFormats = installed.length > 0 ? missingDesired : [];
        const formats = options.missingOnly ? missingFormats : installFormats;
        if (!formats.length) continue;
        candidates.push({ plugin, installed, release, formats });
      }
      this.progress('all', 'installing', `Installing ${groupTitle} plugins`, 0);
      const failures = [];
      for (const [index, { plugin, installed, release, formats }] of candidates.entries()) {
        if (signal?.aborted) throw Object.assign(new Error('Operation cancelled.'), { name: 'AbortError', code: 'ABORT_ERR' });
        const basePercent = Math.round((index / candidates.length) * 100);
        const spanPercent = 100 / candidates.length;
        try {
          const groups = this.#groupReleaseAssets(release, formats);
          await this.#installReleaseGroups({
            plugin,
            release,
            groups,
            overwrite: Boolean(options.overwrite || installed.length > 0),
            progressId: plugin.id,
            phase: 'installing',
            statusText: {
              downloading: `Downloading ${plugin.name} (${index + 1} of ${candidates.length})`,
              installing: `Installing ${plugin.name} (${index + 1} of ${candidates.length})`,
            },
            basePercent,
            spanPercent,
            signal,
          });
          this.progress(plugin.id, 'installing', `Installed ${plugin.name} (${index + 1} of ${candidates.length})`, Math.round(((index + 1) / candidates.length) * 100));
        } catch (error) {
          if (signal?.aborted || error?.name === 'AbortError' || error?.code === 'ABORT_ERR') throw error;
          failures.push(`${plugin.name}: ${error.message}`);
          await this.log(`installAll (${plugin.id}): ${error.message}`).catch(() => {});
        }
      }
      if (failures.length) {
        const installedOk = candidates.length - failures.length;
        throw new Error(`Installed ${installedOk} of ${candidates.length} plugins; ${failures.length} failed (${failures.slice(0, 2).join('; ')}).`);
      }
    });
  }
  async updateAll(options = {}){
    await this.getState();
    const filterType = options.type && PLUGIN_TYPES.includes(options.type) ? options.type : null;
    const plugins = this.catalog.filter(plugin => {
      if (!filterType) return true;
      const pluginType = plugin.type || (plugin.category === 'Instrument' ? 'synth' : 'fx');
      return pluginType === filterType;
    });
    const groupTitle = filterType ? { drum: 'Drum', synth: 'Synth', fx: 'FX' }[filterType] : 'all';
    return this.operate('all', async signal => {
      const candidates = [];
      for (const plugin of plugins) {
        const installed = await this.installer.detect(plugin);
        if (!installed.length) continue;
        const releases = normalizeReleases(this.releases.get(plugin.id)?.data || [], {
          platform: this.platform, arch: this.arch, repo: plugin.repo, includePrereleases: this.settings.includePrereleases,
        });
        const release = releases.find(r => r.assets.some(a => a.compatible));
        if (!release) continue;
        const formats = installed.filter(item => {
          const current = semver.valid(item.version);
          const latest = semver.valid(release.tag);
          return Boolean(current && latest && semver.gt(latest, current) && hasCompatibleAssetForFormat(release, item.format));
        }).map(item => item.format);
        if (formats.length) candidates.push({ plugin, release, formats });
      }
      this.progress('all', 'updating', `Updating ${groupTitle} plugins`, 0);
      const failures = [];
      for (const [index, { plugin, release, formats }] of candidates.entries()) {
        if (signal?.aborted) throw Object.assign(new Error('Operation cancelled.'), { name: 'AbortError', code: 'ABORT_ERR' });
        const basePercent = Math.round((index / candidates.length) * 100);
        const spanPercent = 100 / candidates.length;
        try {
          const groups = this.#groupReleaseAssets(release, formats);
          await this.#installReleaseGroups({
            plugin,
            release,
            groups,
            overwrite: true,
            progressId: plugin.id,
            phase: 'updating',
            statusText: {
              downloading: `Downloading ${plugin.name} update (${index + 1} of ${candidates.length})`,
              installing: `Updating ${plugin.name} (${index + 1} of ${candidates.length})`,
            },
            basePercent,
            spanPercent,
            signal,
          });
          this.progress(plugin.id, 'updating', `Updated ${plugin.name} (${index + 1} of ${candidates.length})`, Math.round(((index + 1) / candidates.length) * 100));
        } catch (error) {
          if (signal?.aborted || error?.name === 'AbortError' || error?.code === 'ABORT_ERR') throw error;
          failures.push(`${plugin.name}: ${error.message}`);
          await this.log(`updateAll (${plugin.id}): ${error.message}`).catch(() => {});
        }
      }
      if (failures.length) {
        const updatedOk = candidates.length - failures.length;
        throw new Error(`Updated ${updatedOk} of ${candidates.length} plugins; ${failures.length} failed (${failures.slice(0, 2).join('; ')}).`);
      }
    });
  }
  async manageAll(){
    await this.getState();
    return this.operate('all', async signal => {
      const detected = await Promise.all(this.catalog.map(async plugin => {
        const installed = await this.installer.detect(plugin);
        const allowed = platformFormats(this.platform);
        const supported = Object.keys(plugin.bundleNames).filter(f => allowed.includes(f));
        const releases = normalizeReleases(this.releases.get(plugin.id)?.data || [], {
          platform: this.platform, arch: this.arch, repo: plugin.repo, includePrereleases: this.settings.includePrereleases,
        });
        const release = releases.find(r => r.assets.some(a => a.compatible));
        if (!release) return null;
        const formats = [...new Set(installed
          .filter(item => !item.managed && supported.includes(item.format) && hasCompatibleAssetForFormat(release, item.format))
          .map(item => item.format))];
        return formats.length ? { plugin, release, formats } : null;
      }));
      const candidates = detected.filter(Boolean);
      this.progress('all', 'managing', 'Managing all unmanaged plugins', 0);
      const failures = [];
      await candidates.reduce(async (previous, { plugin, release, formats }, index) => {
        await previous;
        if (signal?.aborted) throw Object.assign(new Error('Operation cancelled.'), { name: 'AbortError', code: 'ABORT_ERR' });
        const basePercent = Math.round((index / candidates.length) * 100);
        const spanPercent = 100 / candidates.length;
        try {
          const groups = this.#groupReleaseAssets(release, formats);
          await this.#installReleaseGroups({
            plugin,
            release,
            groups,
            overwrite: true,
            progressId: plugin.id,
            phase: 'managing',
            statusText: {
              downloading: `Downloading ${plugin.name} (${index + 1} of ${candidates.length})`,
              installing: `Managing ${plugin.name} (${index + 1} of ${candidates.length})`,
            },
            basePercent,
            spanPercent,
            signal,
          });
          this.progress(plugin.id, 'managing', `Managed ${plugin.name} (${index + 1} of ${candidates.length})`, Math.round(((index + 1) / candidates.length) * 100));
        } catch (error) {
          if (signal?.aborted || error?.name === 'AbortError' || error?.code === 'ABORT_ERR') throw error;
          failures.push(`${plugin.name}: ${error.message}`);
          await this.log(`manageAll (${plugin.id}): ${error.message}`).catch(() => {});
        }
      }, Promise.resolve());
      if (failures.length) {
        const managedOk = candidates.length - failures.length;
        throw new Error(`Managed ${managedOk} of ${candidates.length} plugins; ${failures.length} failed (${failures.slice(0, 2).join('; ')}).`);
      }
    });
  }
  async uninstallAll(options = {}){
    await this.getState();
    const plugins = this.catalog;
    return this.operate('all', async () => {
      this.progress('all', 'removing', 'Removing all installed plugins', 0);
      const failures = [];
      let total = 0;
      for (const [index, plugin] of plugins.entries()) {
        const installed = await this.installer.detect(plugin);
        const formats = installed.map(item => item.format);
        if (formats.length) {
          total++;
          try {
            await this.installer.uninstall({
              plugin,
              formats,
              unmanaged: Boolean(options.unmanaged ?? true),
            });
            if ((this.platform === 'win32' || this.platform === 'linux') && this.desktopShortcuts && formats.includes('Standalone')) {
              await this.desktopShortcuts.remove({ plugin }).catch(() => {});
            }
          } catch (error) {
            failures.push(`${plugin.name}: ${error.message}`);
            await this.log(`uninstallAll (${plugin.id}): ${error.message}`).catch(() => {});
          }
        }
        this.progress('all', 'removing', 'Removing all installed plugins', Math.round(((index + 1) / plugins.length) * 100));
      }
      if (failures.length) {
        const removedOk = total - failures.length;
        throw new Error(`Removed ${removedOk} of ${total} plugins; ${failures.length} failed (${failures.slice(0, 2).join('; ')}).`);
      }
    });
  }
}
