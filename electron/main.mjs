import {app,BrowserWindow,ipcMain,dialog,shell,session,Menu,protocol,net,screen,safeStorage,nativeImage,nativeTheme} from 'electron';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Installer,createDesktopShortcuts} from '../core/installer.mjs';
import {encodeIco} from '../core/win-icon.mjs';
import {GitHubClient} from '../core/github.mjs';
import {FORMATS,findPlugin} from '../core/releases.mjs';
import {ManagerService} from '../core/service.mjs';
import {readJSON,writeJSON} from '../core/storage.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function bundledScreenshotsDir(){
  const source=path.join(root,'public','bundled-screenshots');
  const built=path.join(root,'dist','bundled-screenshots');
  return existsSync(source)?source:built;
}
const origin='openvst://app';
app.setName('OpenVST Manager');
if(process.platform==='win32')app.setAppUserModelId('com.alanmarcero.openvstmanager');
protocol.registerSchemesAsPrivileged([{scheme:'openvst',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
if(!app.isPackaged && process.env.OPENVST_DATA_DIR)app.setPath('userData',path.resolve(process.env.OPENVST_DATA_DIR));
if(!app.requestSingleInstanceLock())app.quit();
else {
  app.disableHardwareAcceleration();
  let window;
  app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus();}});
  app.whenReady().then(async()=>{
  session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  session.defaultSession.setPermissionCheckHandler(()=>false);
  const dataDir=app.getPath('userData');
  const bundledCatalog=JSON.parse(await readFile(path.join(root,'catalog.json'),'utf8'));
  const client=new GitHubClient({cacheDir:path.join(dataDir,'cache'),appVersion:app.getVersion(),bundledScreenshotsDir:bundledScreenshotsDir()});
  const tokenCipher={
    isAvailable:()=>safeStorage.isEncryptionAvailable(),
    encrypt:plain=>safeStorage.encryptString(plain).toString('base64'),
    decrypt:cipher=>safeStorage.decryptString(Buffer.from(cipher,'base64')),
  };
  const desktopShortcuts=createDesktopShortcuts({
    platform:process.platform,
    desktopDir:app.getPath('desktop'),
    iconCacheDir:path.join(dataDir,'shortcut-icons'),
    linuxIconPath:path.join(root,'assets','icon.png'),
    buildShortcutIcon:(pngBuffer,sizes)=>{
      const source=nativeImage.createFromBuffer(pngBuffer);
      if(source.isEmpty())throw new Error('Could not decode plugin icon');
      const {width,height}=source.getSize();
      const frames=sizes.map(size=>{
        if(size===width && size===height)return {size,data:pngBuffer};
        return {size,data:source.resize({width:size,height:size,quality:'best'}).toPNG()};
      });
      return encodeIco(frames);
    },
    writeShortcut:(shortcutPath,options)=>shell.writeShortcutLink(shortcutPath,'create',options),
    readShortcut:shortcutPath=>shell.readShortcutLink(shortcutPath),
  });
  const manager=new ManagerService({dataDir,
    client,
    installer:new Installer({dataDir,plugins:bundledCatalog}),
    appVersion:app.getVersion(),bundledCatalog,
    screenshotBaseUrl:`${origin}/screenshots`,
    tokenCipher,
    desktopShortcuts,
    onProgress:progress=>{if(window&&!window.isDestroyed())window.webContents.send('manager:progress',progress);}
  });
  protocol.handle('openvst',async request=>{
    const url=new URL(request.url);
    if(url.hostname!=='app')return new Response('Forbidden',{status:403});
    let pathname;
    try{pathname=decodeURIComponent(url.pathname);}catch{return new Response('Bad request',{status:400});}
    if(pathname.startsWith('/screenshots/')){
      const id=pathname.slice('/screenshots/'.length).replace(/\.png$/i,'');
      const plugin=findPlugin(manager.catalog,id);
      if(!plugin)return new Response('Not found',{status:404});
      try{
        const shot=await client.screenshot(plugin.repo,plugin.screenshotPath);
        return new Response(shot.data,{status:200,headers:{'Content-Type':shot.contentType,'Cache-Control':'no-store'}});
      }catch{
        return new Response('Not found',{status:404});
      }
    }
    const file=path.resolve(root,'dist','.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(path.join(root,'dist')+path.sep))return new Response('Forbidden',{status:403});
    return net.fetch(pathToFileURL(file).href);
  });
  const handlers={
    getState:()=>manager.getState(),refresh:()=>manager.refresh(),
    install:request=>manager.install(request),uninstall:request=>manager.uninstall(request),
    installAll:options=>manager.installAll(options),manageAll:()=>manager.manageAll(),updateAll:options=>manager.updateAll(options),
    uninstallAll:options=>manager.uninstallAll(options),
    move:request=>manager.move(request),moveAll:()=>manager.moveAll(),
    saveSettings:patch=>manager.saveSettings(patch),
    checkAppUpdate:()=>manager.checkAppUpdate({force:true}),
    installAppUpdate:async()=>{
      const result=await manager.installAppUpdate();
      if(result?.success && result?.launched && (process.platform==='win32' || process.platform==='linux')){
        setTimeout(()=>app.quit(), 800);
      }
      return result;
    },
    getActivityLog:()=>manager.getActivityLog(),
    clearActivityLog:()=>manager.clearActivityLog(),
    clearCache:()=>manager.clearCache(),
    cancelOperation:()=>manager.cancelOperation(),
    listBackups:()=>manager.listBackups(),
    restoreBackup:name=>manager.restoreBackup(name),
    deleteBackup:name=>manager.deleteBackup(name),
    syncDesktopShortcuts:()=>manager.syncDesktopShortcuts(),
    exportSetup:async()=>{
      const setup=await manager.exportSetup();
      const result=await dialog.showSaveDialog(window,{
        title:'Export OpenVST Manager setup',
        defaultPath:path.join(app.getPath('documents'),'openvst-setup.json'),
        filters:[{name:'JSON Setup',extensions:['json']}],
      });
      if(result.canceled || !result.filePath)return null;
      await writeJSON(result.filePath,setup);
      return {path:result.filePath,installedCount:setup.installed.length};
    },
    importSetup:async()=>{
      const result=await dialog.showOpenDialog(window,{
        title:'Import OpenVST Manager setup',
        filters:[{name:'JSON Setup',extensions:['json']}],
        properties:['openFile'],
      });
      if(result.canceled || !result.filePaths[0])return null;
      const raw=await readJSON(result.filePaths[0],null);
      return manager.importSetup(raw);
    },
    installLocalFile:async id=>{
      const result=await dialog.showOpenDialog(window,{
        title:'Install plugin from local archive',
        filters:[{name:'Plugin Archives',extensions:['zip','tgz','gz']}],
        properties:['openFile'],
      });
      if(result.canceled || !result.filePaths[0])return null;
      return manager.installLocal({id,archivePath:result.filePaths[0],overwrite:true});
    },
    setTheme:async nextTheme=>{
      if(!Object.prototype.hasOwnProperty.call(themeBackgrounds,nextTheme))return false;
      nativeTheme.themeSource=nextTheme==='light'?'light':'dark';
      if(window && !window.isDestroyed())window.setBackgroundColor(themeBackgrounds[nextTheme]);
      windowState={...windowState,theme:nextTheme};
      await writeJSON(windowStateFile,windowState).catch(()=>{});
      return true;
    },
    launchStandalone:async id=>{
      const target=await manager.resolveLaunchTarget(id);
      if(process.platform==='linux'){
        await new Promise((resolve,reject)=>{
          const child=spawn(target.path,[],{detached:true,stdio:'ignore'});
          child.once('error',reject);
          child.once('spawn',()=>{
            child.unref();
            resolve();
          });
        });
        return {launched:true,path:target.path};
      }
      const openError=await shell.openPath(target.path);
      if(openError)throw new Error(openError);
      return {launched:true,path:target.path};
    },
    openDataFolder:async()=>{
      await mkdir(dataDir,{recursive:true});
      const openError=await shell.openPath(dataDir);
      if(openError)throw new Error(openError);
    },
    chooseDirectory:async format=>{
      if(!FORMATS.includes(format))throw new Error('Unknown plugin format.');
      const state=await manager.getState();
      const standaloneByPlatform={darwin:'App (.app)',win32:'Standalone (.exe)'};
      const titlesByFormat={VST3:'VST3',AU:'Audio Units (AU)',Standalone:standaloneByPlatform[process.platform]||'Standalone'};
      const result=await dialog.showOpenDialog(window,{title:`Choose ${titlesByFormat[format]} folder`,defaultPath:state.settings.paths[format],properties:['openDirectory','createDirectory']});
      return result.canceled?null:result.filePaths[0];
    },
    chooseBackupDirectory:async()=>{
      const state=await manager.getState();
      const result=await dialog.showOpenDialog(window,{title:'Choose Backups folder',defaultPath:state.settings.backupFolder,properties:['openDirectory','createDirectory']});
      return result.canceled?null:result.filePaths[0];
    },
    openExternal:async value=>{
      const url=new URL(value);
      const isGitHub = url.hostname === 'github.com' && (url.pathname === '/alanmarcero' || url.pathname.startsWith('/alanmarcero/'));
      const isWebsite = url.hostname === 'alanmarcero.com' || url.hostname === 'www.alanmarcero.com';
      if(url.protocol!=='https:' || (!isGitHub && !isWebsite) || url.username || url.password || url.port) {
        throw new Error('Only Alan Marcero website and GitHub links can be opened.');
      }
      await shell.openExternal(url.href);
    },
    openFolder:async value=>{
      if(typeof value!=='string'||!value.trim()||!path.isAbsolute(value)||value.includes('\0'))throw new Error('Choose an absolute folder path.');
      const resolved=path.resolve(value);
      const state=await manager.getState();
      const allowedRoots=[
        ...Object.values(state.settings.paths||{}),
        state.settings.backupFolder,
        dataDir,
      ].filter(Boolean).map(p=>path.resolve(p));
      const allowedInstalls=state.plugins.flatMap(p=>p.installed.map(i=>path.resolve(i.path)));
      const normalizeCmp=p=>process.platform==='win32'?p.toLowerCase():p;
      const targetCmp=normalizeCmp(resolved);
      const backupRootPath=state.settings.backupFolder && path.resolve(state.settings.backupFolder);
      const backupRootCmp=backupRootPath && normalizeCmp(backupRootPath);
      const isBackupChild=Boolean(backupRootCmp && normalizeCmp(path.dirname(resolved))===backupRootCmp);
      const isAllowed=isBackupChild
        || allowedRoots.some(r=>normalizeCmp(r)===targetCmp)
        || allowedInstalls.some(p=>normalizeCmp(p)===targetCmp||normalizeCmp(path.dirname(p))===targetCmp);
      if(!isAllowed)throw new Error('Only configured plugin, backup, or data folders can be opened.');
      const info=await stat(resolved).catch(()=>null);
      const folderToOpen=info&&!info.isDirectory()?path.dirname(resolved):resolved;
      if(!info)await mkdir(folderToOpen,{recursive:true});
      const openError=await shell.openPath(folderToOpen);
      if(openError)throw new Error(openError);
    }
  };
  for(const [name,handler] of Object.entries(handlers))ipcMain.handle(`manager:${name}`,async(event,...args)=>{
    if(!window || event.sender!==window.webContents || event.senderFrame!==window.webContents.mainFrame || !event.senderFrame.url.startsWith(origin+'/'))throw new Error('Untrusted window.');
    return handler(...args);
  });
  const themeBackgrounds={light:'#f4f6f7',dark:'#111e27',cyberpunk:'#0a1120'};
  const windowStateFile=path.join(dataDir,'window-state.json');
  const isVisibleOnAnyDisplay=bounds=>{
    if(!Number.isFinite(bounds.x)||!Number.isFinite(bounds.y))return false;
    return screen.getAllDisplays().some(display=>{
      const area=display.workArea;
      const overlapX=Math.min(bounds.x+bounds.width,area.x+area.width)-Math.max(bounds.x,area.x);
      const overlapY=Math.min(bounds.y+bounds.height,area.y+area.height)-Math.max(bounds.y,area.y);
      return overlapX>=120 && overlapY>=80;
    });
  };
  const savedRaw=await readJSON(windowStateFile,null).catch(()=>null);
  const isKnownTheme=typeof savedRaw?.theme==='string' && Object.prototype.hasOwnProperty.call(themeBackgrounds,savedRaw.theme);
  const initialTheme=isKnownTheme?savedRaw.theme:'light';
  nativeTheme.themeSource=initialTheme==='light'?'light':'dark';
  const initialWidth=savedRaw&&Number.isFinite(savedRaw.width)?Math.max(860,Math.min(3840,Math.round(savedRaw.width))):1220;
  const initialHeight=savedRaw&&Number.isFinite(savedRaw.height)?Math.max(620,Math.min(2400,Math.round(savedRaw.height))):820;
  const hasVisiblePos=Boolean(savedRaw&&isVisibleOnAnyDisplay({width:initialWidth,height:initialHeight,x:savedRaw.x,y:savedRaw.y}));
  let windowState={
    width:initialWidth,
    height:initialHeight,
    ...(hasVisiblePos?{x:Math.round(savedRaw.x),y:Math.round(savedRaw.y)}:{}),
    isMaximized:Boolean(savedRaw?.isMaximized),
    theme:initialTheme,
  };
  function createWindow(){
    window=new BrowserWindow({width:windowState.width,height:windowState.height,
      ...(Number.isInteger(windowState.x)&&Number.isInteger(windowState.y)?{x:windowState.x,y:windowState.y}:{}),
      minWidth:860,minHeight:620,title:'OpenVST Manager',backgroundColor:themeBackgrounds[windowState.theme]||'#f4f6f7',show:true,
      icon:path.join(root,'assets','icon.png'),
      webPreferences:{preload:path.join(root,'electron','preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
    if(windowState.isMaximized)window.maximize();
    let saveTimer=null;
    const captureBounds=()=>{
      if(!window||window.isDestroyed())return;
      const maximized=window.isMaximized();
      if(!maximized&&!window.isMinimized()){
        const b=window.getBounds();
        windowState={...windowState,...b,isMaximized:false};
      }else{
        windowState={...windowState,isMaximized:maximized};
      }
    };
    const scheduleSave=()=>{
      captureBounds();
      clearTimeout(saveTimer);
      saveTimer=setTimeout(()=>writeJSON(windowStateFile,windowState).catch(()=>{}),250);
    };
    window.on('resize',scheduleSave);
    window.on('move',scheduleSave);
    window.on('maximize',scheduleSave);
    window.on('unmaximize',scheduleSave);
    window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    window.webContents.on('will-navigate',event=>event.preventDefault());
    window.on('close',event=>{
      if(manager.busy){event.preventDefault();dialog.showMessageBox(window,{type:'info',message:'An installation is still running.',detail:'Wait for it to finish before closing OpenVST Manager.'});return;}
      clearTimeout(saveTimer);
      captureBounds();
      writeJSON(windowStateFile,windowState).catch(()=>{});
    });
    window.loadURL(origin+'/index.html');
  }
  const sendMenuAction=action=>{
    if(!window || window.isDestroyed()){
      createWindow();
      window.webContents.once('did-finish-load',()=>{
        if(window && !window.isDestroyed())window.webContents.send('manager:menu-action',action);
      });
      return;
    }
    if(window.isMinimized())window.restore();
    window.focus();
    window.webContents.send('manager:menu-action',action);
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform==='darwin'?[{label:app.name,submenu:[{role:'about'},{type:'separator'},{label:'Check for Updates…',click:()=>sendMenuAction('check-app-update')},{label:'Settings…',accelerator:'CmdOrCtrl+,',click:()=>sendMenuAction('settings')},{type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]}]:[{label:'File',submenu:[{label:'Settings…',accelerator:'CmdOrCtrl+,',click:()=>sendMenuAction('settings')},{label:'Refresh Catalog',accelerator:'CmdOrCtrl+R',click:()=>sendMenuAction('refresh')},{type:'separator'},{role:'quit'}]}]),
    {label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
    {label:'View',submenu:[{label:'Refresh Catalog',accelerator:'CmdOrCtrl+R',click:()=>sendMenuAction('refresh')},{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]},
    {label:'Window',submenu:[{role:'minimize'},{role:'close'}]},
    {label:'Help',submenu:[{label:'Check for Updates…',click:()=>sendMenuAction('check-app-update')},{type:'separator'},{label:'Project & support',click:()=>shell.openExternal('https://github.com/alanmarcero/alan-m-OpenVSTManager')},{label:'Download manager updates',click:()=>shell.openExternal('https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/latest')}]}
  ]));
  createWindow();
  app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});
  app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
  app.on('before-quit',event=>{if(manager.busy)event.preventDefault();});
  }).catch(error=>{console.error(error);app.quit();});
}
