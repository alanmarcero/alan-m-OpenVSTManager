const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('manager',{
  getState:()=>ipcRenderer.invoke('manager:getState'),
  refresh:()=>ipcRenderer.invoke('manager:refresh'),
  install:request=>ipcRenderer.invoke('manager:install',request),
  installAll:options=>ipcRenderer.invoke('manager:installAll',options),
  manageAll:()=>ipcRenderer.invoke('manager:manageAll'),
  updateAll:options=>ipcRenderer.invoke('manager:updateAll',options),
  uninstall:request=>ipcRenderer.invoke('manager:uninstall',request),
  uninstallAll:options=>ipcRenderer.invoke('manager:uninstallAll',options),
  move:request=>ipcRenderer.invoke('manager:move',request),
  moveAll:()=>ipcRenderer.invoke('manager:moveAll'),
  saveSettings:settings=>ipcRenderer.invoke('manager:saveSettings',settings),
  chooseDirectory:format=>ipcRenderer.invoke('manager:chooseDirectory',format),
  chooseBackupDirectory:()=>ipcRenderer.invoke('manager:chooseBackupDirectory'),
  checkAppUpdate:()=>ipcRenderer.invoke('manager:checkAppUpdate'),
  installAppUpdate:()=>ipcRenderer.invoke('manager:installAppUpdate'),
  openExternal:url=>ipcRenderer.invoke('manager:openExternal',url),
  openFolder:folder=>ipcRenderer.invoke('manager:openFolder',folder),
  openDataFolder:()=>ipcRenderer.invoke('manager:openDataFolder'),
  getActivityLog:()=>ipcRenderer.invoke('manager:getActivityLog'),
  clearActivityLog:()=>ipcRenderer.invoke('manager:clearActivityLog'),
  clearCache:()=>ipcRenderer.invoke('manager:clearCache'),
  cancelOperation:()=>ipcRenderer.invoke('manager:cancelOperation'),
  listBackups:()=>ipcRenderer.invoke('manager:listBackups'),
  restoreBackup:name=>ipcRenderer.invoke('manager:restoreBackup',name),
  deleteBackup:name=>ipcRenderer.invoke('manager:deleteBackup',name),
  syncDesktopShortcuts:()=>ipcRenderer.invoke('manager:syncDesktopShortcuts'),
  exportSetup:()=>ipcRenderer.invoke('manager:exportSetup'),
  importSetup:()=>ipcRenderer.invoke('manager:importSetup'),
  installLocalFile:id=>ipcRenderer.invoke('manager:installLocalFile',id),
  setTheme:theme=>ipcRenderer.invoke('manager:setTheme',theme),
  launchStandalone:id=>ipcRenderer.invoke('manager:launchStandalone',id),
  onProgress:callback=>{
    const listener=(_event,progress)=>callback(progress);
    ipcRenderer.on('manager:progress',listener);
    return ()=>ipcRenderer.removeListener('manager:progress',listener);
  },
  onMenuAction:callback=>{
    const listener=(_event,action)=>callback(action);
    ipcRenderer.on('manager:menu-action',listener);
    return ()=>ipcRenderer.removeListener('manager:menu-action',listener);
  }
});
