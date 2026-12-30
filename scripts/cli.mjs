#!/usr/bin/env node
import path from 'node:path';
import {homedir} from 'node:os';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import semver from 'semver';
import {Installer} from '../core/installer.mjs';
import {GitHubClient} from '../core/github.mjs';
import {findPlugin} from '../core/releases.mjs';
import {ManagerService} from '../core/service.mjs';
import {readJSON,writeJSON} from '../core/storage.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {values,positionals}=parseArgs({allowPositionals:true,options:{format:{type:'string',default:'VST3'},type:{type:'string'},version:{type:'string'},'data-dir':{type:'string'},overwrite:{type:'boolean'},json:{type:'boolean'},help:{type:'boolean'}}});
const [command='list',id,folder]=positionals;
if(values.help){
  console.log('OpenVST Manager\n\nlist [--type drum|synth|fx] [--json]\ninstalled [--type drum|synth|fx] [--json]\nupdates [--type drum|synth|fx] [--json]\nrefresh [--type drum|synth|fx] [--json]\ninstall <plugin> [--version <tag>] [--format VST3|AU|Standalone] [--overwrite]\ninstall-file <plugin> <archive> [--overwrite]\ninstall-all [--type drum|synth|fx] [--overwrite]\nmanage-all\nupdate-all [--type drum|synth|fx] [--overwrite]\nmove <plugin> [--format VST3|AU|Standalone] [--overwrite]\nmove-all\nuninstall <plugin> [--format VST3|AU|Standalone]\nuninstall-all\npaths [VST3|AU|Standalone <folder>] [--json]\nformats [VST3,AU,Standalone] [--json]\ngroup-formats [drum|synth|fx] [VST3,AU,Standalone|default] [--json]\nplugin-formats <plugin> [VST3,AU,Standalone|default] [--json]\nshortcuts [global|drum|synth|fx] [on|off|default] [--json]\nbackups [--json]\nrestore-backup <name>\ndelete-backup <name>\nexport-setup <file>\nimport-setup <file>\ncheck-update [--json]\nlog [--json]\nclear-log\nclear-cache\n\n--data-dir <folder> uses an isolated settings/receipt directory.');
  process.exit(0);
}
const config=process.platform==='darwin'?path.join(homedir(),'Library','Application Support'):process.platform==='win32'?(process.env.APPDATA||path.join(homedir(),'AppData','Roaming')):(process.env.XDG_CONFIG_HOME||path.join(homedir(),'.config'));
const dataDir=path.resolve(values['data-dir']||process.env.OPENVST_DATA_DIR||path.join(config,'OpenVST Manager'));
const bundledCatalog=JSON.parse(await readFile(path.join(root,'catalog.json'),'utf8'));
const appVersion=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version;
const sourceShots=path.join(root,'public','bundled-screenshots');
const builtShots=path.join(root,'dist','bundled-screenshots');
const manager=new ManagerService({dataDir,client:new GitHubClient({cacheDir:path.join(dataDir,'cache'),appVersion,bundledScreenshotsDir:existsSync(sourceShots)?sourceShots:builtShots}),installer:new Installer({dataDir,plugins:bundledCatalog}),
  appVersion,
  bundledCatalog,
  onProgress:({message,percent})=>console.error(message+(percent===undefined?'':` ${percent}%`))});
try{
  if(command==='manage-all'){
    await manager.manageAll();
    process.exit(0);
  }
  if(command==='formats'){
    const state=await manager.getState();
    const parsed=id?id.split(',').map(s=>s.trim()).filter(Boolean):null;
    const result=parsed?await manager.saveSettings({preferredFormats:parsed}):state;
    console.log(JSON.stringify(result.settings.preferredFormats,null,2));
    process.exit(0);
  }
  if(command==='group-formats'){
    const state=await manager.getState();
    const scope=(id||'').toLowerCase();
    if(!scope){
      console.log(JSON.stringify(state.settings.groupFormats||{},null,2));
      process.exit(0);
    }
    if(!['drum','synth','fx'].includes(scope))throw new Error('Choose drum, synth, or fx.');
    const nextMap={...(state.settings.groupFormats||{})};
    if(folder){
      const reset=folder.toLowerCase()==='default';
      if(reset)delete nextMap[scope];
      if(!reset)nextMap[scope]=folder.split(',').map(s=>s.trim()).filter(Boolean);
    }
    const result=folder?await manager.saveSettings({groupFormats:nextMap}):state;
    console.log(JSON.stringify(result.settings.groupFormats||{},null,2));
    process.exit(0);
  }
  if(command==='install-file'){
    const state=await manager.getState();
    const plugin=findPlugin(state.plugins,id);
    if(!plugin)throw new Error('Unknown plugin. Run list to see plugin IDs.');
    if(!folder)throw new Error('Provide an archive path.');
    await manager.installLocal({id:plugin.id,archivePath:path.resolve(folder),overwrite:Boolean(values.overwrite ?? true)});
    process.exit(0);
  }
  if(command==='plugin-formats'){
    const state=await manager.getState();
    const plugin=findPlugin(state.plugins,id);
    if(!plugin)throw new Error('Unknown plugin. Run list to see plugin IDs.');
    const nextMap={...(state.settings.pluginFormats||{})};
    if(folder){
      nextMap[plugin.id]=folder.toLowerCase()==='default'?null:folder.split(',').map(s=>s.trim()).filter(Boolean);
    }
    const result=folder?await manager.saveSettings({pluginFormats:nextMap}):state;
    console.log(JSON.stringify(result.settings.pluginFormats?.[plugin.id]||null,null,2));
    process.exit(0);
  }
  if(command==='shortcuts'){
    const state=await manager.getState();
    const scope=(id||'').toLowerCase();
    const mode=(folder||'').toLowerCase();
    if(!scope){
      console.log(JSON.stringify({global:Boolean(state.settings.createDesktopShortcuts),groups:state.settings.groupDesktopShortcuts||{}},null,2));
      process.exit(0);
    }
    if(scope==='global'){
      if(mode!=='on' && mode!=='off')throw new Error('Use on or off for global shortcuts.');
      const next=await manager.saveSettings({createDesktopShortcuts:mode==='on'});
      console.log(JSON.stringify({global:Boolean(next.settings.createDesktopShortcuts),groups:next.settings.groupDesktopShortcuts||{}},null,2));
      process.exit(0);
    }
    if(!['drum','synth','fx'].includes(scope))throw new Error('Choose global, drum, synth, or fx.');
    if(!['on','off','default'].includes(mode))throw new Error('Use on, off, or default for group shortcuts.');
    const nextGroups={...(state.settings.groupDesktopShortcuts||{})};
    if(mode==='default')delete nextGroups[scope];
    if(mode!=='default')nextGroups[scope]=mode==='on';
    const next=await manager.saveSettings({groupDesktopShortcuts:nextGroups});
    console.log(JSON.stringify({global:Boolean(next.settings.createDesktopShortcuts),groups:next.settings.groupDesktopShortcuts||{}},null,2));
    process.exit(0);
  }
  if(command==='backups'){
    const list=await manager.listBackups();
    if(values.json)console.log(JSON.stringify(list,null,2));
    if(!values.json)list.entries.forEach(entry=>{
      const sizeMb=(entry.size/1048576).toFixed(1);
      const sizeText=entry.size?`${sizeMb}MB`:'-';
      console.log([entry.name,sizeText,entry.modifiedAt].join('\t'));
    });
    process.exit(0);
  }
  if(command==='restore-backup'){
    if(!id)throw new Error('Provide a backup folder name.');
    await manager.restoreBackup(id);
    console.log(`Restored ${id}.`);
    process.exit(0);
  }
  if(command==='delete-backup'){
    if(!id)throw new Error('Provide a backup folder name.');
    await manager.deleteBackup(id);
    console.log(`Deleted backup ${id}.`);
    process.exit(0);
  }
  if(command==='export-setup'){
    if(!id)throw new Error('Provide an output file path.');
    const setup=await manager.exportSetup();
    await writeJSON(path.resolve(id),setup);
    console.log(`Exported setup (${setup.installed.length} installed plugins) to ${path.resolve(id)}.`);
    process.exit(0);
  }
  if(command==='import-setup'){
    if(!id)throw new Error('Provide a setup JSON file path.');
    const raw=await readJSON(path.resolve(id),null);
    const result=await manager.importSetup(raw);
    console.log(JSON.stringify({totalInSetup:result.totalInSetup,missingIds:result.missingIds},null,2));
    process.exit(0);
  }
  if(command==='log'){
    const lines=await manager.getActivityLog();
    if(values.json)console.log(JSON.stringify(lines,null,2));
    else for(const line of lines)console.log(line);
  }else if(command==='clear-log'){
    await manager.clearActivityLog();
    console.log('Activity log cleared.');
  }else if(command==='clear-cache'){
    const next=await manager.clearCache();
    console.log(`Refreshed ${next.plugins.length} plugins.`);
  }else if(command==='check-update'){
    const update=await manager.checkAppUpdate({force:true});
    if(values.json)console.log(JSON.stringify(update,null,2));
    else if(update.error)throw new Error(update.error);
    else console.log(update.available?`Update available: ${update.latestVersion} (current ${update.currentVersion})`:`Up to date (${update.currentVersion})`);
  }else{
    const state=command==='refresh'?await manager.refresh():await manager.getState();
    if(command==='list'||command==='refresh'||command==='installed'||command==='updates'){
      const filterType=(values.type||'').toLowerCase();
      if(filterType && !['drum','synth','fx'].includes(filterType))throw new Error('Choose --type drum, synth, or fx.');
      const filtered=state.plugins.filter(p=>{
        const pluginType=p.type || (p.category==='Instrument' ? 'synth' : 'fx');
        if(filterType && pluginType!==filterType)return false;
        if(command==='installed')return p.installed.length>0;
        if(command==='updates'){
          const latest=p.releases.find(r=>r.assets.some(a=>a.compatible));
          const latestVer=latest&&semver.valid(latest.tag);
          return Boolean(latestVer && p.installed.some(i=>{const cur=semver.valid(i.version);return Boolean(cur && semver.gt(latestVer,cur));}));
        }
        return true;
      });
      if(values.json){
        console.log(JSON.stringify(filtered.map(p=>({id:p.id,name:p.name,type:p.type||null,cpuGrade:p.cpuGrade??null,installSize:p.installSize??null,latest:p.releases[0]?.tag||null,installed:p.installed})),null,2));
      }else{
        filtered.forEach(p=>console.log([p.id,p.type||'plugin',p.cpuGrade?`cpu:${p.cpuGrade}/10`:'cpu:-',p.installSize?`${(p.installSize/1048576).toFixed(1)}MB`:'-',p.releases[0]?.tag||'no release',p.installed.map(i=>`${i.format}:${i.version||'unknown'}${i.managed?'':' (external)'}`).join(', ')||'not installed'].join('\t')));
      }
      if(state.offline)console.error('Some GitHub data is unavailable or cached.');
      else if(state.error)console.error(state.error);
    }else if(command==='paths'){
      const result=id&&folder?await manager.saveSettings({paths:{[id]:path.resolve(folder)}}):state;
      console.log(JSON.stringify(result.settings.paths,null,2));
    }else if(command==='install'){
      const plugin=findPlugin(state.plugins,id);
      if(!plugin)throw new Error('Unknown plugin. Run list to see plugin IDs.');
      const requestedFormats=values.format.split(',').map(s=>s.trim()).filter(Boolean);
      await manager.install({id:plugin.id,tag:values.version||plugin.releases[0]?.tag,formats:requestedFormats,overwrite:Boolean(values.overwrite)});
    }else if(command==='install-all'||command==='update-all'){
      const filterType=(values.type||'').toLowerCase();
      const opts={overwrite:Boolean(values.overwrite),...(filterType?{type:filterType}:{})};
      if(command==='install-all')await manager.installAll(opts);
      if(command==='update-all')await manager.updateAll(opts);
    }else if(command==='move'){
      const plugin=findPlugin(state.plugins,id);
      if(!plugin)throw new Error('Unknown plugin. Run list to see plugin IDs.');
      const requestedFormats=values.format.split(',').map(s=>s.trim()).filter(Boolean);
      await manager.move({id:plugin.id,formats:requestedFormats,overwrite:Boolean(values.overwrite)});
    }else if(command==='move-all')await manager.moveAll();
    else if(command==='uninstall'){
      const plugin=findPlugin(state.plugins,id);
      if(!plugin)throw new Error('Unknown plugin. Run list to see plugin IDs.');
      const requestedFormats=values.format.split(',').map(s=>s.trim()).filter(Boolean);
      await manager.uninstall({id:plugin.id,formats:requestedFormats});
    }
    else if(command==='uninstall-all')await manager.uninstallAll();
    else throw new Error('Unknown command. Use --help.');
  }
}catch(error){console.error(error.message);process.exitCode=1;}
