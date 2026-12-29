import test from 'node:test';
import assert from 'node:assert/strict';
import { PLUGIN_TYPES, compatibleAsset, findPlugin, normalizeReleases, selectAsset, validateCatalog } from '../core/releases.mjs';

const asset = (name, extras = {}) => ({name,browser_download_url:`https://github.com/alanmarcero/openMaster/releases/download/v1.0.0/${name}`,size:100,digest:'sha256:abcd',...extras});
const release = (tag, extras = {}) => ({tag_name:tag,name:tag,draft:false,prerelease:false,published_at:'2026-10-01T00:00:00Z',body:'Notes',html_url:`https://github.com/alanmarcero/openMaster/releases/tag/${tag}`,assets:[asset('openMaster-VST3-macOS.zip')],...extras});

test('selects mac universal, Windows x64 and Linux builds without crossing platforms or architecture',()=>{
 assert.equal(compatibleAsset('openMaster-VST3-macOS.zip','darwin','arm64'),true);
 assert.equal(compatibleAsset('openSausage-macOS-universal.zip','darwin','x64'),true);
 assert.equal(compatibleAsset('openSausage-Windows-x64.zip','darwin','arm64'),false);
 assert.equal(compatibleAsset('openSausage-Windows-x64.zip','win32','x64'),true);
 assert.equal(compatibleAsset('openSausage-Windows-arm64.zip','win32','x64'),false);
 assert.equal(compatibleAsset('openEDMFilter-Linux.zip','linux','x64'),true);
 assert.equal(compatibleAsset('OpenAM-R2-0.4.0-Linux.tar.gz','linux','x64'),true);
 assert.equal(compatibleAsset('OpenAM-JX8P-v2.1.0-Linux-x86_64.tar.gz','linux','x64'),true);
 assert.equal(compatibleAsset('openEDMFilter-Linux.zip','linux','arm64'),false);
 assert.equal(compatibleAsset('source.zip','darwin','arm64'),false);
 assert.equal(compatibleAsset('source.tar.gz','linux','x64'),false);
 assert.equal(compatibleAsset('openMaster-macOS.zip.exe','darwin','arm64'),false);
});

test('stable releases exclude drafts and prereleases and sort by semantic version',()=>{
 const releases=normalizeReleases([release('v1.9.0'),release('v1.10.0'),release('v2.0.0-beta',{prerelease:true}),release('v3.0.0',{draft:true})],{platform:'darwin',arch:'arm64',repo:'openMaster'});
 assert.deepEqual(releases.map(r=>r.tag),['v1.10.0','v1.9.0']);
 assert.equal(releases[0].assets[0].compatible,true);
});

test('prereleases can be selected explicitly, and invalid external asset URLs are discarded',()=>{
 const releases=normalizeReleases([release('v2.0.0-beta',{prerelease:true,assets:[asset('openMaster-macOS.zip'),asset('openMaster-Windows.zip',{browser_download_url:'https://evil.example/a.zip'})]})],{platform:'darwin',arch:'arm64',repo:'openMaster',includePrereleases:true});
 assert.equal(releases.length,1);
 assert.equal(releases[0].assets.length,1);
 assert.equal(selectAsset(releases[0],'VST3').name,'openMaster-macOS.zip');
 assert.throws(()=>selectAsset({assets:[]},'VST3'),/No compatible/);
});

test('format-specific archives are preferred and do not mix AU, VST3, or Standalone, preferring zip over tar.gz',()=>{
 const releases=normalizeReleases([release('v1.0.0',{assets:[
  asset('openMaster-AU-macOS.zip'),
  asset('openMaster-VST3-macOS.zip'),
  asset('openMaster-Standalone-macOS.zip'),
 ]})],{platform:'darwin',arch:'arm64',repo:'openMaster'});
 assert.equal(selectAsset(releases[0],'VST3').name,'openMaster-VST3-macOS.zip');
 assert.equal(selectAsset(releases[0],'AU').name,'openMaster-AU-macOS.zip');
 assert.equal(selectAsset(releases[0],'Standalone').name,'openMaster-Standalone-macOS.zip');

 const linuxTarOnly=normalizeReleases([release('v1.0.0',{assets:[asset('openMaster-Linux.tar.gz')]})],{platform:'linux',arch:'x64',repo:'openMaster'});
 assert.equal(selectAsset(linuxTarOnly[0],'VST3').name,'openMaster-Linux.tar.gz');
 assert.equal(selectAsset(linuxTarOnly[0],'Standalone').name,'openMaster-Linux.tar.gz');

 const linuxBoth=normalizeReleases([release('v1.0.0',{assets:[asset('openMaster-Linux.tar.gz'),asset('openMaster-Linux.zip')]})],{platform:'linux',arch:'x64',repo:'openMaster'});
 assert.equal(selectAsset(linuxBoth[0],'Standalone').name,'openMaster-Linux.zip');
});

test('catalog rejects foreign repos, unsafe bundle paths and duplicate ids',()=>{
 const good={id:'openMaster',repo:'openMaster',name:'openMaster',description:'Mastering',category:'Mastering',bundleNames:{VST3:'openMaster.vst3'}};
 assert.equal(validateCatalog([good]).length,1);
 assert.throws(()=>validateCatalog([{...good,id:'someone/id'}]),/id/);
 assert.throws(()=>validateCatalog([{...good,repo:'someone/repo'}]),/repository/);
 assert.throws(()=>validateCatalog([{...good,bundleNames:{VST3:'../outside.vst3'}}]),/bundle/);
 assert.throws(()=>validateCatalog([good,good]),/duplicate/);
 const renamed={id:'openBassSpace',repo:'openMaster',name:'openBassSpace',description:'Mastering',category:'Mastering',bundleNames:{VST3:'openBassSpace.vst3'}};
 assert.equal(validateCatalog([renamed]).length,1);
});
test('bundled catalog.json is valid and grades every plugin by type, CPU 1-10, and install size', async () => {
 const { readFile } = await import('node:fs/promises');
 const raw = await readFile(new URL('../catalog.json', import.meta.url), 'utf8');
 const catalog = JSON.parse(raw);
 const validated = validateCatalog(catalog);
 assert.equal(validated.length, 42);
 assert.equal(catalog.every(item => PLUGIN_TYPES.includes(item.type)), true);
 assert.equal(validated.every(item => PLUGIN_TYPES.includes(item.type)), true);
 assert.equal(validated.every(item => Number.isInteger(item.cpuGrade) && item.cpuGrade >= 1 && item.cpuGrade <= 10), true);
 assert.equal(validated.every(item => typeof item.cpuPercent === 'number' && Number.isFinite(item.cpuPercent) && item.cpuPercent > 0), true);
 assert.equal(validated.every(item => Number.isInteger(item.installSize) && item.installSize > 0), true);
 assert.equal(validated.every(item => Boolean(item.bundleNames.VST3 && item.bundleNames.AU && item.bundleNames.Standalone)), true);
 assert.equal(Math.min(...validated.map(item => item.cpuGrade)), 1);
 assert.equal(Math.max(...validated.map(item => item.cpuGrade)), 10);
 const base = { id: 'openTest', repo: 'openTest', name: 'openTest', description: 'Test', category: 'Filter', bundleNames: { VST3: 'openTest.vst3' } };
 assert.equal(validateCatalog([{ ...base, type: 'tool' }])[0].type, 'fx');
 assert.throws(() => validateCatalog([{ ...base, type: 'effect' }]), /plugin type/);
 assert.throws(() => validateCatalog([{ ...base, cpuGrade: 0 }]), /cpuGrade/);
 assert.throws(() => validateCatalog([{ ...base, cpuGrade: 11 }]), /cpuGrade/);
 assert.throws(() => validateCatalog([{ ...base, cpuPercent: -0.1 }]), /cpuPercent/);
 assert.throws(() => validateCatalog([{ ...base, cpuPercent: Number.NaN }]), /cpuPercent/);
 assert.throws(() => validateCatalog([{ ...base, installSize: 0 }]), /installSize/);
});
test('catalog supports explicit historical bundle aliases but still rejects unsafe names',()=>{
 const plugin={id:'openMaster',repo:'openMaster',name:'Master',description:'Master',category:'Mastering',bundleNames:{VST3:['openMaster.vst3','Analog Master Strip.vst3']}};
 assert.deepEqual(validateCatalog([plugin])[0].bundleNames.VST3,['openMaster.vst3','Analog Master Strip.vst3']);
 assert.throws(()=>validateCatalog([{...plugin,bundleNames:{VST3:['openMaster.vst3','../../evil.vst3']}}]),/bundle/);
});
test('catalog supports plugin aliases and validates them', () => {
 const plugin = { id: 'openBassSpace', repo: 'openBassSpace', name: 'openBassSpace', description: 'Mastering', category: 'Mastering', aliases: ['openMaster'], bundleNames: { VST3: 'openBassSpace.vst3' } };
 assert.deepEqual(validateCatalog([plugin])[0].aliases, ['openMaster']);
 assert.throws(() => validateCatalog([{ ...plugin, aliases: ['../evil'] }]), /aliases/);
 assert.throws(() => validateCatalog([{ ...plugin, aliases: 'not-an-array' }]), /aliases/);
 assert.throws(() => validateCatalog([{ ...plugin, aliases: [123] }]), /aliases/);
});
test('release notes are the GitHub release body and download names are unchanged', () => {
 const zip = 'openDucker-Windows-x64.zip';
 const releases = normalizeReleases([
  release('v2.7.1', { body: 'Draws the sidechain behind the duck curve.', assets: [asset(zip)] }),
  release('v2.6.1', { body: null }),
 ], { platform: 'win32', arch: 'x64', repo: 'openMaster' });
 assert.equal(releases[0].tag, 'v2.7.1');
 assert.equal(releases[0].notes, 'Draws the sidechain behind the duck curve.');
 assert.equal(releases[0].assets[0].name, zip);
 assert.equal(releases[1].notes, '');
});
test('catalog validates screenshotPath and defaults to canonical preview screenshot', () => {
 const plugin = { id: 'openMaster', repo: 'openMaster', name: 'openMaster', description: 'Mastering', category: 'Mastering', bundleNames: { VST3: 'openMaster.vst3' } };
 assert.equal(validateCatalog([plugin])[0].screenshotPath, 'docs/screenshots/preview.png');
 assert.equal(validateCatalog([{ ...plugin, screenshotPath: 'assets/ui.png' }])[0].screenshotPath, 'assets/ui.png');
 assert.throws(() => validateCatalog([{ ...plugin, screenshotPath: '../secret.png' }]), /screenshot path/);
 assert.throws(() => validateCatalog([{ ...plugin, screenshotPath: '/abs/preview.png' }]), /screenshot path/);
 assert.throws(() => validateCatalog([{ ...plugin, screenshotPath: 'docs/readme.md' }]), /screenshot path/);
 assert.equal(validateCatalog([{ ...plugin, bundledFallback: true }])[0].bundledFallback, true);
 assert.equal(validateCatalog([plugin])[0].bundledFallback, undefined);
 assert.throws(() => validateCatalog([{ ...plugin, bundledFallback: 'yes' }]), /bundledFallback/);
});
test('findPlugin resolves by id, name, or alias case-insensitively', () => {
 const catalog = validateCatalog([
  { id: 'openBassSpace', repo: 'openBassSpace', name: 'openBassSpace', description: 'Width', category: 'Mastering', aliases: ['openMaster'], bundleNames: { VST3: 'openBassSpace.vst3' } },
  { id: 'openKicker', repo: 'openKicker-releases', name: 'openKicker', description: 'Kick', category: 'Instrument', aliases: ['openEDMKick'], bundleNames: { VST3: 'openKicker.vst3' } },
  { id: 'OpenAM-01', repo: 'OpenAM-01-releases', name: 'OpenAM-01', description: 'Synth', category: 'Instrument', aliases: ['OpenAM01'], bundleNames: { VST3: 'OpenAM-01.vst3' } },
  { id: 'OpenAM-QS61', repo: 'OpenAM-QS61', name: 'OpenAM-QS61', description: 'Synth', category: 'Instrument', aliases: ['OpenAMQS61', 'OpenAM_QS61'], bundleNames: { VST3: 'OpenAM-QS61.vst3' } },
 ]);
 assert.equal(findPlugin(catalog, 'openBassSpace')?.id, 'openBassSpace');
 assert.equal(findPlugin(catalog, 'openmaster')?.id, 'openBassSpace');
 assert.equal(findPlugin(catalog, 'openedmkick')?.id, 'openKicker');
 assert.equal(findPlugin(catalog, 'openam01')?.id, 'OpenAM-01');
 assert.equal(findPlugin(catalog, 'openamqs61')?.id, 'OpenAM-QS61');
 assert.equal(findPlugin(catalog, 'missing'), null);
 assert.equal(findPlugin(catalog, ''), null);
});
