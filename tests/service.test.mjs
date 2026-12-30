import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,readFile,access,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {ManagerService,isDirectoryWritable,matchBackupPlugin} from '../core/service.mjs';
const plugin={id:'openMaster',repo:'openMaster',name:'Master',description:'Mastering plugin',category:'Mastering',bundleNames:{VST3:'openMaster.vst3'}};
function createTestTokenCipher(available = true) {
  return {
    isAvailable: () => available,
    encrypt: plain => `enc:${Buffer.from(plain, 'utf8').toString('base64')}`,
    decrypt: cipher => {
      if (!cipher.startsWith('enc:')) throw new Error('Invalid cipher');
      return Buffer.from(cipher.slice(4), 'base64').toString('utf8');
    },
  };
}

async function setup(t, { tokenCipher = createTestTokenCipher() } = {}){
 const dataDir=await mkdtemp(path.join(tmpdir(),'openvst-service-'));t.after(()=>rm(dataDir,{recursive:true,force:true}));
 const client={catalog:async()=>({data:[plugin],stale:false}),releases:async()=>({data:[],stale:false,fetchedAt:12345})};
 const installer={paths:{VST3:'/tmp/plugins'},setPaths(paths){this.paths={...this.paths,...paths};},detect:async()=>[]};
 return {service:new ManagerService({dataDir,client,installer,platform:'darwin',arch:'arm64',appVersion:'1.1.0',bundledCatalog:[plugin],tokenCipher}),dataDir,client};
}
test('state distinguishes no published release from a failed refresh',async t=>{
 const {service,client}=await setup(t);
 const first=await service.getState();assert.deepEqual(first.plugins[0].releases,[]);assert.equal(first.offline,false);
 client.releases=async()=>{throw new Error('Network disconnected');};
 const next=await service.refresh();assert.equal(next.offline,true);assert.match(next.plugins[0].error,/Network disconnected/);
});
test('settings persist and invalid plugin or format cannot reach install',async t=>{
 const {service,dataDir}=await setup(t);
 await service.saveSettings({includePrereleases:true,paths:{VST3:'/tmp/custom-vst3'}});
 const settings=JSON.parse(await readFile(path.join(dataDir,'settings.json'),'utf8'));
 assert.equal(settings.includePrereleases,true);assert.equal(settings.paths.VST3,'/tmp/custom-vst3');
 await assert.rejects(()=>service.install({id:'foreign-repo',tag:'v1',formats:['VST3']}),/Unknown plugin/);
 await assert.rejects(()=>service.install({id:'openMaster',tag:'v1',formats:['AU']}),/format/i);
 await assert.rejects(()=>service.saveSettings({includePrereleases:'yes'}),/boolean/);
});
test('state includes pathOptions with available folder options',async t=>{
 const {service}=await setup(t);
 const state=await service.getState();
 assert.ok(state.pathOptions?.VST3?.length);
 assert.equal(state.pathOptions.VST3[0].label,'User folder (~/Library)');
 assert.equal(state.pathOptions.VST3[1].path,'/Library/Audio/Plug-Ins/VST3');
});
test('failed activity logging cannot turn a committed operation into an error',async t=>{
 const {service}=await setup(t);await service.getState();
 service.log=async()=>{throw new Error('log is read-only');};
 let committed=false;
 const result=await service.operate('openMaster',async()=>{committed=true;});
 assert.equal(committed,true);assert.equal(result.plugins.length,1);
});

test('service routes move, moveAll, and overwrite/unmanaged flags correctly', async t => {
  const {service}=await setup(t);
  let installOptions = null;
  let moveOptions = null;
  let uninstallOptions = null;
  service.installer.install = async (opts) => { installOptions = opts; return []; };
  service.installer.move = async (opts) => { moveOptions = opts; return []; };
  service.installer.uninstall = async (opts) => { uninstallOptions = opts; return []; };
  service.installer.detect = async () => [{ format: 'VST3', version: 'v1', managed: true }];
  service.releases.set('openMaster', {
    data: [{ tag_name: 'v1.0.0', published_at: '2026-10-20T00:00:00Z', assets: [{ name: 'openMaster-macOS.zip', browser_download_url: 'https://example.com/asset.zip', size: 100 }] }],
    fetchedAt: 12345,
  });

  await service.move({ id: 'openMaster', formats: ['VST3'], overwrite: true });
  assert.equal(moveOptions.overwrite, true);
  assert.deepEqual(moveOptions.formats, ['VST3']);

  await service.moveAll();
  assert.ok(moveOptions);

  await service.uninstall({ id: 'openMaster', formats: ['VST3'], unmanaged: true });
  assert.equal(uninstallOptions.unmanaged, true);

  let uninstalledFormats = null;
  service.installer.uninstall = async (opts) => { uninstalledFormats = opts.formats; return []; };
  await service.uninstallAll();
  assert.deepEqual(uninstalledFormats, ['VST3']);
});

test('service routes installAll and updateAll correctly', async t => {
  const {service,client}=await setup(t);
  const installedPlugins = [];
  t.mock.method(globalThis, 'fetch', async () => new Response('hello'));
  service.installer.install = async (opts) => { installedPlugins.push(opts); return []; };
  service.installer.detect = async () => [];
  client.releases = async () => ({
    data: [{ tag_name: 'v1.0.0', published_at: '2026-10-20T00:00:00Z', assets: [{ name: 'openMaster-macOS.zip', browser_download_url: 'https://github.com/alanmarcero/openMaster/releases/download/v1.0.0/openMaster-macOS.zip', size: 5 }] }],
    stale: false,
    fetchedAt: 12345,
  });

  await service.installAll();
  assert.equal(installedPlugins.length, 1);
  assert.equal(installedPlugins[0].plugin.id, 'openMaster');
  assert.equal(installedPlugins[0].tag, 'v1.0.0');

  installedPlugins.length = 0;
  service.installer.detect = async () => [{ format: 'VST3', version: 'v0.9.0', managed: true }];
  await service.updateAll();
  assert.equal(installedPlugins.length, 1);
  assert.equal(installedPlugins[0].plugin.id, 'openMaster');
  assert.equal(installedPlugins[0].tag, 'v1.0.0');
  assert.equal(installedPlugins[0].overwrite, true);
});

test('service encrypts githubToken on disk, omits raw token from getState, and migrates legacy plaintext tokens', async t => {
  const {service, dataDir, client}=await setup(t);
  let lastClientToken = null;
  client.setToken = tok => { lastClientToken = tok; };
  const customBackup = path.join(dataDir, 'custom-backups');
  await service.saveSettings({
    backupFolder: customBackup,
    githubToken: 'ghp_test_token_123',
    preferredFormats: ['VST3'],
    autoCheckAppUpdates: true,
  });

  const state = await service.getState();
  assert.equal(state.settings.backupFolder, customBackup);
  assert.equal(state.settings.hasGithubToken, true);
  assert.equal('githubToken' in state.settings, false);
  assert.equal(lastClientToken, 'ghp_test_token_123');

  const disk = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'));
  assert.equal('githubToken' in disk, false);
  assert.ok(typeof disk.githubTokenEncrypted === 'string' && !disk.githubTokenEncrypted.includes('ghp_test_token_123'));

  // Preserves encrypted token when saving unrelated settings without githubToken patch
  const savedOther = await service.saveSettings({ includePrereleases: true });
  assert.equal(savedOther.settings.hasGithubToken, true);
  assert.equal(lastClientToken, 'ghp_test_token_123');

  // Legacy plaintext settings.json is migrated to githubTokenEncrypted on init
  const legacyDir = await mkdtemp(path.join(tmpdir(), 'openvst-legacy-tok-'));
  t.after(() => rm(legacyDir, { recursive: true, force: true }));
  await writeFile(path.join(legacyDir, 'settings.json'), JSON.stringify({ githubToken: 'ghp_legacy_abc' }), 'utf8');
  let migratedClientToken = null;
  const legacyService = new ManagerService({
    dataDir: legacyDir,
    client: { ...client, setToken: tok => { migratedClientToken = tok; } },
    installer: { paths: { VST3: '/tmp/plugins' }, setPaths() {}, detect: async () => [] },
    platform: 'darwin',
    arch: 'arm64',
    appVersion: '1.4.7',
    bundledCatalog: [plugin],
    tokenCipher: createTestTokenCipher(),
  });
  const legacyState = await legacyService.getState();
  assert.equal(legacyState.settings.hasGithubToken, true);
  assert.equal('githubToken' in legacyState.settings, false);
  assert.equal(migratedClientToken, 'ghp_legacy_abc');
  const migratedDisk = JSON.parse(await readFile(path.join(legacyDir, 'settings.json'), 'utf8'));
  assert.equal('githubToken' in migratedDisk, false);
  assert.ok(migratedDisk.githubTokenEncrypted);

  // Refuses persisting plaintext token when secure storage is unavailable
  const { service: noCipherService } = await setup(t, { tokenCipher: createTestTokenCipher(false) });
  await assert.rejects(() => noCipherService.saveSettings({ githubToken: 'ghp_plain' }), /Secure credential storage/);

  client.appReleases = async () => ({
    data: [{
      tag_name: 'v2.0.0',
      assets: [{
        name: 'OpenVSTManager-2.0.0-mac-arm64.dmg',
        browser_download_url: 'https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/download/v2.0.0/OpenVSTManager-2.0.0-mac-arm64.dmg',
        size: 50,
      }],
    }],
    stale: false,
    fetchedAt: 12345,
  });

  const update = await service.checkAppUpdate({ force: true });
  assert.equal(update.available, true);
  assert.equal(update.latestVersion, '2.0.0');
});
test('service attaches and auto-updates plugin screenshotUrl without failing on screenshot errors', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-shot-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  let version = 'aaa111';
  let failShot = false;
  const client = {
    catalog: async () => ({ data: [plugin], stale: false }),
    releases: async () => ({ data: [], stale: false, fetchedAt: 12345 }),
    screenshot: async () => {
      if (failShot) throw new Error('404 Not Found');
      return { contentType: 'image/png', version, fetchedAt: 12345, stale: false };
    },
  };
  const installer = { paths: { VST3: '/tmp/plugins' }, setPaths() {}, detect: async () => [] };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.3.0', bundledCatalog: [plugin],
    screenshotBaseUrl: 'openvst://app/screenshots',
  });

  const first = await service.getState();
  assert.equal(first.plugins[0].screenshotUrl, 'openvst://app/screenshots/openMaster.png?v=aaa111');

  version = 'bbb222';
  const refreshed = await service.refresh();
  assert.equal(refreshed.plugins[0].screenshotUrl, 'openvst://app/screenshots/openMaster.png?v=bbb222');

  failShot = true;
  const resilient = await service.refresh();
  assert.equal(resilient.offline, false);
  assert.equal(resilient.plugins[0].screenshotUrl, 'openvst://app/screenshots/openMaster.png?v=bbb222');
});

test('init cleans up stale temp downloads and offline requires all plugins to be stale', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-clean-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const staleInstall = path.join(dataDir, 'downloads', 'install-old');
  const staleUpdate = path.join(dataDir, 'downloads', 'update-old');
  await mkdir(staleInstall, { recursive: true });
  await mkdir(staleUpdate, { recursive: true });

  const pluginA = { id: 'openA', repo: 'openA', name: 'A', description: 'A', category: 'FX', bundleNames: { VST3: 'openA.vst3' } };
  const pluginB = { id: 'openB', repo: 'openB', name: 'B', description: 'B', category: 'FX', bundleNames: { VST3: 'openB.vst3' } };
  const client = {
    catalog: async () => ({ data: [pluginA, pluginB], stale: false }),
    releases: async repo => {
      if (repo === 'openA') throw new Error('404 Not Found');
      return { data: [], stale: false, fetchedAt: 12345 };
    },
  };
  const installer = { paths: { VST3: '/tmp/plugins' }, setPaths() {}, detect: async () => [] };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.4.0', bundledCatalog: [pluginA, pluginB],
  });

  const state = await service.getState();
  await assert.rejects(() => access(staleInstall));
  await assert.rejects(() => access(staleUpdate));
  assert.equal(state.offline, false);
  assert.match(state.plugins[0].error, /404 Not Found/);
  assert.equal(state.plugins[1].error, undefined);
});

test('installAll and updateAll report partial failures accurately', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-batch-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const pluginA = { id: 'openA', repo: 'openA', name: 'Alpha', description: 'A', category: 'FX', bundleNames: { VST3: 'openA.vst3' } };
  const pluginB = { id: 'openB', repo: 'openB', name: 'Beta', description: 'B', category: 'FX', bundleNames: { VST3: 'openB.vst3' } };
  t.mock.method(globalThis, 'fetch', async () => new Response('zipdata'));
  const client = {
    catalog: async () => ({ data: [pluginA, pluginB], stale: false }),
    releases: async repo => ({
      data: [{
        tag_name: 'v1.0.0',
        published_at: '2026-10-20T00:00:00Z',
        assets: [{ name: `${repo}-Windows.zip`, browser_download_url: `https://github.com/alanmarcero/${repo}/releases/download/v1.0.0/${repo}-Windows.zip`, size: 7 }],
      }],
      stale: false,
      fetchedAt: 12345,
    }),
  };
  const installedIds = [];
  const installer = {
    paths: { VST3: '/tmp/plugins' },
    setPaths() {},
    detect: async () => [],
    install: async ({ plugin }) => {
      if (plugin.id === 'openB') throw new Error('File in use');
      installedIds.push(plugin.id);
      return [];
    },
  };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.4.0', bundledCatalog: [pluginA, pluginB],
  });

  await assert.rejects(() => service.installAll(), /Installed 1 of 2 plugins; 1 failed \(Beta: File in use\)/);
  assert.deepEqual(installedIds, ['openA']);
});

test('uninstallAll reports partial failures, saveSettings refreshes on token change, and clearCache/getActivityLog work', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-log-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const cacheDir = path.join(dataDir, 'cache');
  await mkdir(cacheDir, { recursive: true });
  await mkdir(path.join(cacheDir, 'screenshots'), { recursive: true });

  const pluginA = { id: 'openA', repo: 'openA', name: 'Alpha', description: 'A', category: 'FX', bundleNames: { VST3: 'openA.vst3' } };
  let releaseCalls = 0;
  const client = {
    cacheDir,
    setToken() {},
    catalog: async () => ({ data: [pluginA], stale: false }),
    releases: async () => {
      releaseCalls++;
      return { data: [], stale: false, fetchedAt: 12345 };
    },
  };
  const installer = {
    paths: { VST3: '/tmp/plugins' },
    setPaths() {},
    detect: async () => [{ format: 'VST3', version: 'v1.0.0', path: '/tmp/plugins/openA.vst3', managed: true }],
    uninstall: async () => { throw new Error('Locked by DAW'); },
  };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.4.1', bundledCatalog: [pluginA],
    tokenCipher: createTestTokenCipher(),
  });

  await service.getState();
  assert.equal(releaseCalls, 1);

  await service.saveSettings({ githubToken: 'ghp_new_token' });
  assert.equal(releaseCalls, 2);

  await assert.rejects(() => service.uninstallAll(), /Removed 0 of 1 plugins; 1 failed \(Alpha: Locked by DAW\)/);
  const log = await service.getActivityLog();
  assert.ok(log.some(line => line.includes('uninstallAll (openA): Locked by DAW')));

  await service.clearCache();
  assert.equal(releaseCalls, 3);
});

test('GitHub HTTP rate limits keep offline false, fetchState bounds concurrency, log rotation keeps history, and enabling autoCheck triggers checkAppUpdate', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-v142-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const plugins = Array.from({ length: 12 }, (_, i) => ({
    id: `openP${i}`, repo: `openP${i}`, name: `Plugin ${i}`,
    description: 'FX', category: 'FX', bundleNames: { VST3: `openP${i}.vst3` },
  }));

  let inFlight = 0;
  let maxInFlight = 0;
  let rateLimited = false;
  let appChecks = 0;
  const client = {
    catalog: async () => ({ data: plugins, stale: false }),
    releases: async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(resolve => setTimeout(resolve, 15));
      inFlight--;
      if (rateLimited) {
        return { data: [], stale: true, httpStatus: 403, error: 'GitHub rate limit reached. Try again later. Add a GitHub Token in Settings to raise the hourly limit.' };
      }
      return { data: [], stale: false, fetchedAt: 12345 };
    },
    appReleases: async () => {
      appChecks++;
      return { data: [], stale: false, fetchedAt: 12345 };
    },
  };
  const installer = { paths: { VST3: '/tmp/plugins' }, setPaths() {}, detect: async () => [] };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.4.2', bundledCatalog: plugins,
  });

  const initial = await service.getState();
  assert.equal(initial.offline, false);
  assert.ok(maxInFlight <= 6, `expected <= 6 concurrent release fetches, got ${maxInFlight}`);

  rateLimited = true;
  const limitedState = await service.refresh();
  assert.equal(limitedState.offline, false);
  assert.match(limitedState.error || '', /GitHub rate limit reached/i);

  await service.saveSettings({ autoCheckAppUpdates: false });
  const checksBeforeEnable = appChecks;
  await service.saveSettings({ autoCheckAppUpdates: true });
  assert.equal(appChecks, checksBeforeEnable + 1);

  const padding = 'x'.repeat(200);
  const { writeFile } = await import('node:fs/promises');
  const lines = Array.from({ length: 1200 }, (_, i) => `2026-11-18T00:00:00.000Z entry-${i} ${padding}\n`).join('');
  await writeFile(path.join(dataDir, 'activity.log'), lines, 'utf8');
  await service.log('final-entry');
  const log = await service.getActivityLog(500);
  assert.equal(log[0].includes('final-entry'), true);
  assert.ok(log.some(line => line.includes('entry-1199')), 'expected recent entries preserved on log rotation');

  await service.clearActivityLog();
  assert.deepEqual(await service.getActivityLog(), []);
});

test('installAll respects preferredFormats, blank backupFolder resets to default, and concurrent init deduplicates', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-pref-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const plugin = {
    id: 'openDual', repo: 'openDual', name: 'Dual', description: 'FX', category: 'FX',
    bundleNames: { VST3: 'openDual.vst3', AU: 'openDual.component' },
  };
  let detectCalls = 0;
  const installedFormats = [];
  t.mock.method(globalThis, 'fetch', async () => new Response('zipdata'));
  const client = {
    catalog: async () => ({ data: [plugin], stale: false }),
    releases: async () => ({
      data: [{
        tag_name: 'v1.0.0', published_at: '2026-11-18T00:00:00Z',
        assets: [
          { name: 'openDual-VST3-macOS.zip', browser_download_url: 'https://github.com/alanmarcero/openDual/releases/download/v1.0.0/openDual-VST3-macOS.zip', size: 7 },
          { name: 'openDual-AU-macOS.zip', browser_download_url: 'https://github.com/alanmarcero/openDual/releases/download/v1.0.0/openDual-AU-macOS.zip', size: 7 },
        ],
      }],
      stale: false, fetchedAt: 12345,
    }),
  };
  const installer = {
    paths: { VST3: '/tmp/vst3', AU: '/tmp/au' },
    setPaths() {},
    detect: async () => { detectCalls++; return []; },
    install: async (opts) => { installedFormats.push(...opts.formats); return []; },
  };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'darwin', arch: 'arm64',
    appVersion: '1.4.3', bundledCatalog: [plugin],
  });

  await Promise.all([service.init(), service.init()]);
  await service.saveSettings({ preferredFormats: ['AU'], backupFolder: '   ' });
  const state = await service.getState();
  assert.equal(state.settings.backupFolder, path.join(dataDir, 'backups'));

  await service.installAll();
  assert.deepEqual(installedFormats, ['AU']);
  assert.ok(detectCalls >= 1);
});

test('saveSettings trims folder paths and re-checks app updates when includePrereleases changes', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-trim-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const plugin = { id: 'openA', repo: 'openA', name: 'Alpha', description: 'FX', category: 'FX', bundleNames: { VST3: 'openA.vst3' } };
  let appChecks = 0;
  const client = {
    catalog: async () => ({ data: [plugin], stale: false }),
    releases: async () => ({ data: [], stale: false, fetchedAt: 12345 }),
    appReleases: async () => {
      appChecks++;
      return {
        data: [{
          tag_name: 'v2.0.0-beta.1',
          prerelease: true,
          assets: [{ name: 'OpenVSTManager-2.0.0-beta.1-win-x64.exe', browser_download_url: 'https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/download/v2.0.0-beta.1/OpenVSTManager-2.0.0-beta.1-win-x64.exe', size: 100 }],
        }],
        stale: false,
        fetchedAt: 12345,
      };
    },
  };
  const installer = { paths: { VST3: '/tmp/plugins' }, setPaths(p) { this.paths = { ...this.paths, ...p }; }, detect: async () => [] };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.4.4', bundledCatalog: [plugin],
    tokenCipher: createTestTokenCipher(),
  });

  const s1 = await service.getState();
  assert.equal(s1.appUpdate.available, false);
  assert.equal(appChecks, 1);

  const customPath = path.join(dataDir, 'custom-vst3');
  let capturedToken = null;
  client.setToken = tok => { capturedToken = tok; };
  const s2 = await service.saveSettings({
    paths: { VST3: `  ${customPath}  ` },
    githubToken: '  ghp_trimmed  ',
    includePrereleases: true,
  });
  assert.equal(s2.settings.paths.VST3, path.resolve(customPath));
  assert.equal(s2.settings.hasGithubToken, true);
  assert.equal('githubToken' in s2.settings, false);
  assert.equal(capturedToken, 'ghp_trimmed');
  assert.equal(appChecks, 2);
  assert.equal(s2.appUpdate.available, true);
  assert.equal(s2.appUpdate.latestVersion, '2.0.0-beta.1');
});
test('service keeps a screenshot url from the bundled image when GitHub is unreachable', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-bundle-'));
  const shots = await mkdtemp(path.join(tmpdir(), 'openvst-service-shots-'));
  t.after(() => Promise.all([
    rm(dataDir, { recursive: true, force: true }),
    rm(shots, { recursive: true, force: true }),
  ]));
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x44]);
  await writeFile(path.join(shots, 'openMaster.png'), png);
  const { GitHubClient } = await import('../core/github.mjs');
  const client = new GitHubClient({
    cacheDir: path.join(dataDir, 'cache'),
    bundledScreenshotsDir: shots,
    fetchImpl: async url => {
      const href = String(url);
      if (href.endsWith('catalog.json')) return new Response(JSON.stringify([plugin]));
      if (href.includes('/releases')) return new Response('[]');
      throw new Error('network down');
    },
  });
  const installer = { paths: { VST3: '/tmp/plugins' }, setPaths() {}, detect: async () => [] };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.4.7', bundledCatalog: [plugin],
    screenshotBaseUrl: 'openvst://app/screenshots',
  });
  const state = await service.getState();
  assert.match(state.plugins[0].screenshotUrl, /^openvst:\/\/app\/screenshots\/openMaster\.png\?v=[a-f0-9]{12}$/);
  assert.equal(state.plugins[0].releases.length, 0);
  assert.equal(state.plugins[0].error, undefined);
});

test('manageAll adopts unmanaged installed plugins with compatible releases and skips ineligible ones', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-manage-all-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  t.mock.method(globalThis, 'fetch', async () => new Response('zipdata'));

  const catalog = [
    { id: 'openUnmanaged', repo: 'openUnmanaged', name: 'Unmanaged Synth', description: 'Synth', category: 'Instrument', bundleNames: { VST3: 'openUnmanaged.vst3', AU: 'openUnmanaged.component' } },
    { id: 'openManaged', repo: 'openManaged', name: 'Managed Synth', description: 'Synth', category: 'Instrument', bundleNames: { VST3: 'openManaged.vst3' } },
    { id: 'openNoRelease', repo: 'openNoRelease', name: 'No Release Synth', description: 'Synth', category: 'Instrument', bundleNames: { VST3: 'openNoRelease.vst3' } },
    { id: 'openUninstalled', repo: 'openUninstalled', name: 'Uninstalled Synth', description: 'Synth', category: 'Instrument', bundleNames: { VST3: 'openUninstalled.vst3' } },
  ];

  const client = {
    catalog: async () => ({ data: catalog, stale: false }),
    releases: async repo => ({
      data: repo === 'openNoRelease' ? [] : [{
        tag_name: 'v1.2.0',
        published_at: '2026-12-20T00:00:00Z',
        assets: [{
          name: `${repo}-VST3-macOS.zip`,
          browser_download_url: `https://github.com/alanmarcero/${repo}/releases/download/v1.2.0/${repo}-VST3-macOS.zip`,
          size: 7,
        }],
      }],
      stale: false,
      fetchedAt: 12345,
    }),
  };

  const detectedByPlugin = {
    openUnmanaged: [
      { format: 'VST3', version: '1.0.0', path: '/tmp/vst3/openUnmanaged.vst3', managed: false },
      { format: 'AU', version: '1.0.0', path: '/tmp/au/openUnmanaged.component', managed: false },
    ],
    openManaged: [{ format: 'VST3', version: 'v1.0.0', path: '/tmp/vst3/openManaged.vst3', managed: true }],
    openNoRelease: [{ format: 'VST3', version: null, path: '/tmp/vst3/openNoRelease.vst3', managed: false }],
    openUninstalled: [],
  };

  const adopted = [];
  const installer = {
    paths: { VST3: '/tmp/vst3', AU: '/tmp/au' },
    setPaths() {},
    detect: async item => detectedByPlugin[item.id] ?? [],
    install: async opts => {
      adopted.push({ id: opts.plugin.id, tag: opts.tag, formats: opts.formats, overwrite: opts.overwrite });
      return [];
    },
  };

  const service = new ManagerService({
    dataDir, client, installer, platform: 'darwin', arch: 'arm64',
    appVersion: '1.4.45', bundledCatalog: catalog,
  });

  await service.manageAll();
  assert.deepEqual(adopted, [
    { id: 'openUnmanaged', tag: 'v1.2.0', formats: ['VST3'], overwrite: true },
  ]);
});

test('getState computes installed bundle byte size on disk and preserves bundled catalog metrics', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-metrics-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const bundleDir = path.join(dataDir, 'vst3', 'openMaster.vst3', 'Contents', 'x86_64-win');
  await mkdir(bundleDir, { recursive: true });
  await writeFile(path.join(bundleDir, 'openMaster.vst3'), Buffer.alloc(4096, 7));

  const bundled = [{
    ...plugin,
    type: 'fx',
    cpuGrade: 3,
    installSize: 9012345,
  }];
  const client = {
    catalog: async () => ({ data: [plugin], stale: false }),
    releases: async () => ({ data: [], stale: false, fetchedAt: 12345 }),
  };
  const installer = {
    paths: { VST3: path.join(dataDir, 'vst3') },
    setPaths() {},
    detect: async () => [{ format: 'VST3', version: 'v1.0.0', path: path.join(dataDir, 'vst3', 'openMaster.vst3'), managed: true }],
  };
  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.5.1', bundledCatalog: bundled,
  });

  const state = await service.getState();
  assert.equal(state.plugins[0].type, 'fx');
  assert.equal(state.plugins[0].cpuGrade, 3);
  assert.equal(state.plugins[0].installSize, 9012345);
  assert.equal(state.plugins[0].installed[0].size, 4096);
});

test('supports global preferredFormats, per-plugin pluginFormats overrides, and missingOnly installs', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-per-plugin-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  t.mock.method(globalThis, 'fetch', async () => new Response('zipdata'));

  const catalog = [
    { id: 'openSynth', repo: 'openSynth', name: 'Synth', description: 'Synth', category: 'Instrument', bundleNames: { VST3: 'openSynth.vst3', Standalone: 'openSynth' } },
    { id: 'openFX', repo: 'openFX', name: 'FX', description: 'FX', category: 'Filter', bundleNames: { VST3: 'openFX.vst3', Standalone: 'openFX' } },
  ];
  const client = {
    catalog: async () => ({ data: catalog, stale: false }),
    releases: async repo => ({
      data: [{
        tag_name: 'v1.0.0',
        published_at: '2026-12-28T00:00:00Z',
        assets: [{
          name: `${repo}-Windows.zip`,
          browser_download_url: `https://github.com/alanmarcero/${repo}/releases/download/v1.0.0/${repo}-Windows.zip`,
          size: 7,
        }],
      }],
      stale: false,
      fetchedAt: 12345,
    }),
  };

  const calls = [];
  const detectedById = { openSynth: [], openFX: [] };
  const installer = {
    paths: { VST3: path.resolve(dataDir, 'vst3'), Standalone: path.resolve(dataDir, 'standalone') },
    setPaths(p) { this.paths = { ...this.paths, ...p }; },
    detect: async p => detectedById[p.id] ?? [],
    install: async opts => {
      calls.push({ id: opts.plugin.id, formats: opts.formats });
      return [];
    },
  };

  const service = new ManagerService({
    dataDir, client, installer, platform: 'win32', arch: 'x64',
    appVersion: '1.7.0', bundledCatalog: catalog,
  });

  await service.saveSettings({
    preferredFormats: ['VST3', 'Standalone'],
    pluginFormats: { openFX: ['VST3'] },
  });
  await service.installAll();
  assert.deepEqual(calls, [
    { id: 'openSynth', formats: ['VST3', 'Standalone'] },
    { id: 'openFX', formats: ['VST3'] },
  ]);

  // Installed plugin missing Standalone gets Standalone installed via missingOnly
  calls.length = 0;
  detectedById.openSynth = [{ format: 'VST3', version: 'v1.0.0', path: path.resolve(dataDir, 'vst3', 'openSynth.vst3'), managed: true }];
  detectedById.openFX = [{ format: 'VST3', version: 'v1.0.0', path: path.resolve(dataDir, 'vst3', 'openFX.vst3'), managed: true }];
  await service.installAll({ missingOnly: true });
  assert.deepEqual(calls, [
    { id: 'openSynth', formats: ['Standalone'] },
  ]);

  // Clearing per-plugin override reverts openFX to global preferredFormats
  calls.length = 0;
  await service.saveSettings({ pluginFormats: { openFX: null } });
  const cleared = await service.getState();
  assert.deepEqual(cleared.settings.pluginFormats, {});
  await service.installAll({ missingOnly: true });
  assert.deepEqual(calls, [
    { id: 'openSynth', formats: ['Standalone'] },
    { id: 'openFX', formats: ['Standalone'] },
  ]);
});

test('manages Windows Desktop shortcuts globally and per plugin across install, move, settings toggle, and uninstall', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-shortcuts-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  t.mock.method(globalThis, 'fetch', async () => new Response('zipdata'));

  const catalog = [
    { id: 'openSynth', repo: 'openSynth', name: 'OpenSynth', description: 'Synth', category: 'Instrument', bundleNames: { VST3: 'openSynth.vst3', Standalone: 'openSynth' } },
    { id: 'openFX', repo: 'openFX', name: 'OpenFX', description: 'FX', category: 'Filter', bundleNames: { VST3: 'openFX.vst3', Standalone: 'openFX' } },
  ];
  const client = {
    catalog: async () => ({ data: catalog, stale: false }),
    releases: async repo => ({
      data: [{
        tag_name: 'v1.0.0',
        published_at: '2026-12-28T00:00:00Z',
        assets: [{
          name: `${repo}-Windows.zip`,
          browser_download_url: `https://github.com/alanmarcero/${repo}/releases/download/v1.0.0/${repo}-Windows.zip`,
          size: 7,
        }],
      }],
      stale: false,
      fetchedAt: 12345,
    }),
  };

  const detectedById = {
    openSynth: [{ format: 'Standalone', version: 'v1.0.0', path: path.join(path.resolve(dataDir, 'standalone'), 'openSynth.exe'), managed: true }],
    openFX: [],
  };
  const shortcutOps = [];
  const desktopShortcuts = {
    ensure: async ({ plugin: target, targetPath }) => { shortcutOps.push({ op: 'ensure', id: target.id, targetPath }); },
    upgradeExisting: async ({ plugin: target, targetPath }) => { shortcutOps.push({ op: 'upgrade', id: target.id, targetPath }); return true; },
    remove: async ({ plugin: target }) => { shortcutOps.push({ op: 'remove', id: target.id }); },
  };
  const standaloneDir = path.resolve(dataDir, 'standalone');
  const movedStandaloneDir = path.resolve(dataDir, 'standalone-moved');
  const installer = {
    paths: { VST3: path.resolve(dataDir, 'vst3'), Standalone: standaloneDir },
    setPaths(p) { this.paths = { ...this.paths, ...p }; },
    detect: async p => detectedById[p.id] ?? [],
    async install(opts) {
      const next = opts.formats.map(format => ({
        format,
        version: opts.tag,
        path: format === 'Standalone'
          ? path.join(this.paths.Standalone, `${opts.plugin.id}.exe`)
          : path.join(this.paths.VST3, `${opts.plugin.id}.vst3`),
        managed: true,
      }));
      detectedById[opts.plugin.id] = next;
      return next;
    },
    move: async opts => {
      const next = [{ format: 'Standalone', version: 'v1.0.0', path: path.join(movedStandaloneDir, `${opts.plugin.id}.exe`), managed: true }];
      detectedById[opts.plugin.id] = next;
      return next;
    },
    uninstall: async opts => {
      detectedById[opts.plugin.id] = (detectedById[opts.plugin.id] ?? []).filter(item => !opts.formats.includes(item.format));
      return detectedById[opts.plugin.id];
    },
  };

  const service = new ManagerService({
    dataDir, client, installer, desktopShortcuts, platform: 'win32', arch: 'x64',
    appVersion: '1.7.4', bundledCatalog: catalog,
  });

  // Initial library load upgrades existing Standalone shortcuts once, not on subsequent refreshes
  await service.getState();
  assert.deepEqual(shortcutOps, [
    { op: 'upgrade', id: 'openSynth', targetPath: path.join(standaloneDir, 'openSynth.exe') },
  ]);
  shortcutOps.length = 0;
  await service.refresh();
  assert.deepEqual(shortcutOps, []);
  detectedById.openSynth = [];

  // Enable Standalone + Desktop shortcuts globally, disable shortcut for openFX only
  await service.saveSettings({
    preferredFormats: ['VST3', 'Standalone'],
    createDesktopShortcuts: true,
    pluginDesktopShortcuts: { openFX: false },
  });
  await service.install({ id: 'openSynth', tag: 'v1.0.0', formats: ['VST3', 'Standalone'] });
  await service.install({ id: 'openFX', tag: 'v1.0.0', formats: ['VST3', 'Standalone'] });
  assert.deepEqual(shortcutOps, [
    { op: 'ensure', id: 'openSynth', targetPath: path.join(standaloneDir, 'openSynth.exe') },
    { op: 'remove', id: 'openFX' },
  ]);

  // Moving Standalone .exe updates the shortcut target
  shortcutOps.length = 0;
  await service.move({ id: 'openSynth', formats: ['Standalone'] });
  assert.deepEqual(shortcutOps, [
    { op: 'ensure', id: 'openSynth', targetPath: path.join(movedStandaloneDir, 'openSynth.exe') },
  ]);

  // Toggling per-plugin shortcut on openFX immediately creates its shortcut; resetting global off removes both
  shortcutOps.length = 0;
  await service.saveSettings({ pluginDesktopShortcuts: { openFX: true } });
  assert.deepEqual(shortcutOps, [
    { op: 'ensure', id: 'openFX', targetPath: path.join(standaloneDir, 'openFX.exe') },
  ]);

  // Uninstalling Standalone removes the shortcut
  shortcutOps.length = 0;
  await service.uninstall({ id: 'openSynth', formats: ['Standalone'] });
  assert.deepEqual(shortcutOps, [
    { op: 'remove', id: 'openSynth' },
  ]);

  await assert.rejects(() => service.saveSettings({ createDesktopShortcuts: 'yes' }), /Desktop shortcuts setting must be boolean/);
  await assert.rejects(() => service.saveSettings({ pluginDesktopShortcuts: { openFX: 'yes' } }), /Invalid per-plugin desktop shortcuts/);
});

test('supports per-group Desktop shortcuts, group install/update, backup listing/deletion, standalone launch resolution, and cancellation', async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'openvst-service-v180-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const standaloneDir = path.resolve(dataDir, 'standalone');
  await mkdir(standaloneDir, { recursive: true });
  const { writeFile } = await import('node:fs/promises');
  const synthExe = path.join(standaloneDir, 'openSynth.exe');
  const drumExe = path.join(standaloneDir, 'openDrum.exe');
  const fxExe = path.join(standaloneDir, 'openFX.exe');
  await Promise.all([
    writeFile(synthExe, 'mz-synth'),
    writeFile(drumExe, 'mz-drum'),
    writeFile(fxExe, 'mz-fx'),
  ]);

  const catalog = [
    { id: 'openDrum', repo: 'openDrum', name: 'OpenDrum', description: 'Drum', category: 'Instrument', type: 'drum', bundleNames: { VST3: 'openDrum.vst3', Standalone: 'openDrum' } },
    { id: 'openSynth', repo: 'openSynth', name: 'OpenSynth', description: 'Synth', category: 'Instrument', type: 'synth', bundleNames: { VST3: 'openSynth.vst3', Standalone: 'openSynth' } },
    { id: 'openFX', repo: 'openFX', name: 'OpenFX', description: 'FX', category: 'Filter', type: 'fx', bundleNames: { VST3: 'openFX.vst3', Standalone: 'openFX' } },
  ];
  const installedById = {
    openDrum: [{ format: 'Standalone', version: 'v1.0.0', path: drumExe, managed: true }],
    openSynth: [{ format: 'Standalone', version: 'v1.0.0', path: synthExe, managed: true }],
    openFX: [{ format: 'Standalone', version: 'v1.0.0', path: fxExe, managed: true }],
  };
  const shortcutOps = [];
  const installOps = [];
  const desktopShortcuts = {
    ensure: async ({ plugin, targetPath }) => { shortcutOps.push({ op: 'ensure', id: plugin.id, targetPath }); },
    remove: async ({ plugin }) => { shortcutOps.push({ op: 'remove', id: plugin.id }); },
  };
  const downloadGate = { notifyStarted: null };
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    if (downloadGate.notifyStarted) {
      await new Promise((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })), { once: true });
        downloadGate.notifyStarted(resolve);
      });
    }
    return new Response('zipdata');
  });
  const client = {
    catalog: async () => ({ data: catalog, stale: false }),
    releases: async repo => ({
      data: [{
        tag_name: 'v2.0.0',
        published_at: '2026-12-29T00:00:00Z',
        assets: [{
          name: `${repo}-Windows.zip`,
          browser_download_url: `https://github.com/alanmarcero/${repo}/releases/download/v2.0.0/${repo}-Windows.zip`,
          size: 7,
        }],
      }],
      stale: false,
      fetchedAt: 12345,
    }),
  };
  const installer = {
    paths: { VST3: path.resolve(dataDir, 'vst3'), Standalone: standaloneDir },
    setPaths(p) { this.paths = { ...this.paths, ...p }; },
    detect: async plugin => installedById[plugin.id] ?? [],
    install: async ({ plugin, tag, formats }) => {
      installOps.push({ id: plugin.id, tag, formats });
      const vst3Dir = path.join(dataDir, 'vst3');
      installedById[plugin.id] = formats.map(format => {
        const folder = format === 'Standalone' ? standaloneDir : vst3Dir;
        const ext = format === 'Standalone' ? '.exe' : '.vst3';
        return { format, version: tag, path: path.join(folder, `${plugin.id}${ext}`), managed: true };
      });
      return installedById[plugin.id];
    },
  };
  const service = new ManagerService({
    dataDir, client, installer, desktopShortcuts, platform: 'win32', arch: 'x64',
    appVersion: '1.8.0', bundledCatalog: catalog,
  });

  await service.getState();

  // Enable desktop shortcuts for synths ONLY (even when global Standalone is not selected)
  await service.saveSettings({ groupDesktopShortcuts: { synth: true } });
  assert.deepEqual(shortcutOps, [
    { op: 'ensure', id: 'openSynth', targetPath: synthExe },
  ]);

  // Turn synth group shortcuts OFF -> removes only synth shortcut
  shortcutOps.length = 0;
  await service.saveSettings({ groupDesktopShortcuts: { synth: false } });
  assert.deepEqual(shortcutOps, [
    { op: 'remove', id: 'openSynth' },
  ]);
  await assert.rejects(() => service.saveSettings({ groupDesktopShortcuts: { bogus: true } }), /Invalid per-group desktop shortcuts/);

  // Per-group updateAll updates only synths
  await service.updateAll({ type: 'synth' });
  assert.deepEqual(installOps, [
    { id: 'openSynth', tag: 'v2.0.0', formats: ['Standalone'] },
  ]);

  // Per-group installAll installs only uninstalled drums
  installOps.length = 0;
  installedById.openDrum = [];
  installedById.openFX = [];
  await service.installAll({ type: 'drum' });
  assert.deepEqual(installOps, [
    { id: 'openDrum', tag: 'v2.0.0', formats: ['VST3'] },
  ]);

  // Launch target resolution verifies Standalone exists on disk
  const target = await service.resolveLaunchTarget('openSynth');
  assert.equal(target.path, synthExe);
  await assert.rejects(() => service.resolveLaunchTarget('openFX'), /Standalone is not installed/);

  // Backup listing & safe deletion
  const backupRoot = path.join(dataDir, 'backups');
  await mkdir(path.join(backupRoot, 'openSynth-v1.0.0'), { recursive: true });
  await writeFile(path.join(backupRoot, 'openSynth-v1.0.0', 'openSynth.vst3'), 'backup-bytes');
  const listed = await service.listBackups();
  assert.equal(listed.entries.length, 1);
  assert.equal(listed.entries[0].name, 'openSynth-v1.0.0');
  assert.ok(listed.totalBytes >= 12);
  await assert.rejects(() => service.deleteBackup('../escape'), /Invalid backup name/);
  const afterDelete = await service.deleteBackup('openSynth-v1.0.0');
  assert.equal(afterDelete.entries.length, 0);

  // Cancelling an in-flight install aborts cleanly and unlocks the service
  const startedGate = Promise.withResolvers();
  downloadGate.notifyStarted = () => startedGate.resolve();
  const pendingInstall = service.install({ id: 'openFX', tag: 'v2.0.0', formats: ['VST3'] });
  await startedGate.promise;
  assert.equal(service.cancelOperation(), true);
  await assert.rejects(() => pendingInstall, /Operation cancelled/);
  assert.equal(service.busy, false);
  downloadGate.notifyStarted = null;

  // Per-group formats allow synths to include Standalone while drums/FX remain VST3-only
  await service.saveSettings({ groupFormats: { synth: ['VST3', 'Standalone'] } });
  const stateWithGroupFormats = await service.getState();
  assert.deepEqual(stateWithGroupFormats.settings.groupFormats, { synth: ['VST3', 'Standalone'] });
  installOps.length = 0;
  installedById.openSynth = [];
  await service.installAll({ type: 'synth' });
  assert.deepEqual(installOps, [
    { id: 'openSynth', tag: 'v2.0.0', formats: ['VST3', 'Standalone'] },
  ]);
  await assert.rejects(() => service.saveSettings({ groupFormats: { bogus: ['VST3'] } }), /Invalid per-group formats/);

  // Local archive install rejects non-archive paths and installs verified local zips with shortcuts
  await assert.rejects(() => service.installLocal({ id: 'openSynth', archivePath: 'relative.zip' }), /local \.zip or \.tar\.gz/i);
  const yazl = await import('yazl');
  const { createWriteStream } = await import('node:fs');
  const localZip = path.join(dataDir, 'openSynth-v2.4.0-Windows.zip');
  await new Promise((resolve, reject) => {
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from('vst3-bin'), 'openSynth/openSynth.vst3/Contents/x86_64-win/openSynth.vst3');
    zip.addBuffer(Buffer.from(JSON.stringify({ Name: 'OpenSynth', Version: '2.4.0' })), 'openSynth/openSynth.vst3/Contents/Resources/moduleinfo.json');
    zip.addBuffer(Buffer.from('mz-exe'), 'openSynth/openSynth.exe');
    zip.end();
    zip.outputStream.pipe(createWriteStream(localZip)).on('close', resolve).on('error', reject);
  });
  await service.saveSettings({ groupDesktopShortcuts: { synth: true } });
  shortcutOps.length = 0;
  installOps.length = 0;
  await service.installLocal({ id: 'openSynth', archivePath: localZip });
  assert.deepEqual(installOps, [
    { id: 'openSynth', tag: 'v2.4.0', formats: ['VST3', 'Standalone'] },
  ]);
  assert.deepEqual(shortcutOps, [
    { op: 'ensure', id: 'openSynth', targetPath: synthExe },
  ]);

  // matchBackupPlugin prefers longest ID prefix (e.g., OpenAM-NL3-HW over OpenAM-NL3)
  const nlCatalog = [
    { id: 'OpenAM-NL3', name: 'OpenAM-NL3' },
    { id: 'OpenAM-NL3-HW', name: 'OpenAM-NL3-HW' },
  ];
  assert.equal(matchBackupPlugin(nlCatalog, 'OpenAM-NL3-HW-v1.0.0')?.plugin.id, 'OpenAM-NL3-HW');
  assert.equal(matchBackupPlugin(nlCatalog, 'OpenAM-NL3-v1.0.0')?.plugin.id, 'OpenAM-NL3');

  // Backup restore validates folder, restores bundles, and syncs desktop shortcuts
  const restoreBackupDir = path.join(backupRoot, 'openSynth-v1.5.0');
  await mkdir(path.join(restoreBackupDir, 'openSynth.vst3', 'Contents', 'x86_64-win'), { recursive: true });
  await writeFile(path.join(restoreBackupDir, 'openSynth.vst3', 'Contents', 'x86_64-win', 'openSynth.vst3'), 'v150-bin');
  await writeFile(path.join(restoreBackupDir, 'openSynth.exe'), 'v150-exe');
  const backupsWithRestore = await service.listBackups();
  assert.equal(backupsWithRestore.entries[0].canRestore, true);
  assert.equal(backupsWithRestore.entries[0].pluginId, 'openSynth');
  installOps.length = 0;
  shortcutOps.length = 0;
  await service.restoreBackup('openSynth-v1.5.0');
  assert.deepEqual(installOps, [
    { id: 'openSynth', tag: 'v1.5.0', formats: ['VST3', 'Standalone'] },
  ]);
  assert.deepEqual(shortcutOps, [
    { op: 'ensure', id: 'openSynth', targetPath: synthExe },
  ]);
  await assert.rejects(() => service.restoreBackup('../escape'), /Invalid backup name/);

  // syncDesktopShortcuts ensures enabled synths and cleans disabled groups
  shortcutOps.length = 0;
  const syncResult = await service.syncDesktopShortcuts();
  assert.equal(syncResult.synced, 1);
  assert.deepEqual(shortcutOps.filter(op => op.op === 'ensure'), [
    { op: 'ensure', id: 'openSynth', targetPath: synthExe },
  ]);

  // Portable setup export & cross-platform import strips unsupported formats (AU on win32) and computes missingIds
  const exported = await service.exportSetup();
  assert.equal(exported.schema, 'openvst-manager-setup/v1');
  assert.equal('githubToken' in exported.settings, false);
  assert.equal('paths' in exported.settings, false);
  installedById.openDrum = [];
  installedById.openFX = [];
  const imported = await service.importSetup({
    ...exported,
    settings: {
      ...exported.settings,
      preferredFormats: ['VST3', 'AU'],
      groupFormats: { synth: ['VST3', 'AU', 'Standalone'] },
    },
    installed: [
      { id: 'openSynth', formats: ['VST3', 'Standalone'] },
      { id: 'openDrum', formats: ['VST3'] },
    ],
  });
  assert.deepEqual(imported.state.settings.preferredFormats, ['VST3']);
  assert.deepEqual(imported.state.settings.groupFormats, { synth: ['VST3', 'Standalone'] });
  assert.deepEqual(imported.missingIds, ['openDrum']);
  await assert.rejects(() => service.importSetup({ schema: 'wrong' }), /valid OpenVST Manager setup file/i);

  // installAll({ ids }) installs only the requested subset
  installOps.length = 0;
  await service.installAll({ ids: ['openDrum'] });
  assert.deepEqual(installOps, [
    { id: 'openDrum', tag: 'v2.0.0', formats: ['VST3'] },
  ]);

  // isDirectoryWritable reports true for writable folders and non-existent children of writable parents
  assert.equal(await isDirectoryWritable(dataDir), true);
  assert.equal(await isDirectoryWritable(path.join(dataDir, 'not-created-yet', 'nested')), true);
  const stateWithWritable = await service.getState();
  assert.equal(stateWithWritable.pathWritable.VST3, true);
  assert.equal(stateWithWritable.pathWritable.backup, true);

  // updateAll skips installed formats that lack a compatible asset in the latest release
  const vst3OnlyRelease = [{
    tag_name: 'v3.0.0',
    assets: [{
      name: 'openSynth-VST3-Windows-x64.zip',
      browser_download_url: 'https://github.com/alanmarcero/openSynth/releases/download/v3.0.0/openSynth-VST3-Windows-x64.zip',
      size: 7,
    }],
  }];
  service.releases.set('openSynth', { data: vst3OnlyRelease, fetchedAt: Date.now(), stale: false });
  installedById.openSynth = [
    { format: 'VST3', version: 'v2.0.0', path: path.join(dataDir, 'vst3', 'openSynth.vst3'), managed: true },
    { format: 'Standalone', version: 'v2.0.0', path: synthExe, managed: true },
  ];
  installOps.length = 0;
  await service.updateAll({ type: 'synth' });
  assert.deepEqual(installOps, [
    { id: 'openSynth', tag: 'v3.0.0', formats: ['VST3'] },
  ]);
});
