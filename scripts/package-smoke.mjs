import {_electron as electron} from '@playwright/test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readJSON} from '../core/storage.mjs';
function resolvePackagedBinary(){
  if(process.platform==='win32')return path.resolve('release/win-unpacked/OpenVST Manager.exe');
  if(process.platform==='darwin')return path.resolve(`release/mac${process.arch==='arm64'?'-arm64':''}/OpenVST Manager.app/Contents/MacOS/OpenVST Manager`);
  const linuxDefault=path.resolve('release/linux-unpacked/alan-m-openvstmanager');
  return existsSync(linuxDefault)?linuxDefault:path.resolve('release/linux-unpacked/OpenVST Manager');
}
const executablePath=resolvePackagedBinary();
const temporary=await realpath(await mkdtemp(path.join(tmpdir(),'openvst-package-')));
let application;
try{
  application=await electron.launch({executablePath,args:[`--user-data-dir=${temporary}`],env:{...process.env,OPENVST_DATA_DIR:path.join(temporary,'ignored-override')},timeout:60000});
  const page=await application.firstWindow();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.getByRole('button',{name:'Settings',exact:true}).waitFor({timeout:90000});
  const state=await page.evaluate(()=>window.manager.getState());
  const backups=await page.evaluate(()=>window.manager.listBackups());
  const bundledCatalog=await readJSON(path.resolve('catalog.json'));
  const {data:catalog}=await readJSON(path.join(temporary,'cache','catalog.json'),{data:bundledCatalog});
  assert.deepEqual(state.plugins.map(plugin=>plugin.id).sort(),catalog.map(plugin=>plugin.id).sort());
  assert.equal(typeof state.pathWritable?.VST3,'boolean');
  assert.equal(typeof state.pathWritable?.backup,'boolean');
  assert.equal(Array.isArray(backups?.entries),true);
  assert.equal(await application.evaluate(({app})=>app.isPackaged),true);
  assert.equal(await application.evaluate(({app})=>app.getPath('userData')),temporary);
  await page.getByRole('button',{name:'Cyberpunk',exact:true}).click();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('heading',{name:'Installation folders'}).waitFor();
  await page.reload();
  await page.getByRole('button',{name:'Cyberpunk',exact:true}).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'cyberpunk');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({packaged:true,platform:process.platform,arch:process.arch,plugins:state.plugins.length,themePersistence:true}));
}finally{
  if(application)await application.close();
  await rm(temporary,{recursive:true,force:true});
}
