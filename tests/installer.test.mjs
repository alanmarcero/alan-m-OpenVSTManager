import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Installer, createDesktopShortcuts, defaultPaths, inspectArchiveFormats, inspectDirectoryFormats, standardPathOptions } from '../core/installer.mjs';

const plugin = { id: 'test-plugin', bundleNames: { VST3: 'Test.vst3', AU: 'Test.component', Standalone: 'Test' } };

function zip(entries) {
  const parts = [], records = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const filename = Buffer.from(name), body = Buffer.from(content), header = Buffer.alloc(30), record = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt32LE(crc32(body), 14);
    header.writeUInt32LE(body.length, 18); header.writeUInt32LE(body.length, 22); header.writeUInt16LE(filename.length, 26);
    record.writeUInt32LE(0x02014b50); record.writeUInt16LE(0x0314, 4); record.writeUInt16LE(20, 6);
    record.writeUInt32LE(crc32(body), 16); record.writeUInt32LE(body.length, 20); record.writeUInt32LE(body.length, 24);
    record.writeUInt16LE(filename.length, 28); record.writeUInt32LE((0o100755 << 16) >>> 0, 38); record.writeUInt32LE(offset, 42);
    parts.push(header, filename, body); records.push(record, filename); offset += 30 + filename.length + body.length;
  }
  const directory = Buffer.concat(records), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

async function fixture(t, { platform = 'darwin' } = {}) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'openvst-installer-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  const paths = { VST3: path.join(root, 'vst3'), AU: path.join(root, 'au'), Standalone: path.join(root, 'standalone') };
  const installer = new Installer({ dataDir, paths, platform, home: root, plugins: [plugin] });
  const archivePath = path.join(root, 'plugins.zip');
  async function archive(version = 'v1', entries = null) {
    const bytes = zip(entries ?? [['package/VST3/Test.vst3/Contents/MacOS/Test', version], ['package/AU/Test.component/Contents/MacOS/Test', version]]);
    await writeFile(archivePath, bytes);
    return { archivePath, digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}` };
  }
  return { root, dataDir, paths, installer, archive };
}

test('provides per-user paths for supported operating systems', () => {
  assert.deepEqual(defaultPaths({ platform: 'darwin', home: '/home/test' }), {
    VST3: '/home/test/Library/Audio/Plug-Ins/VST3',
    AU: '/home/test/Library/Audio/Plug-Ins/Components',
    Standalone: '/home/test/Applications',
  });
  assert.deepEqual(defaultPaths({ platform: 'linux', home: '/home/test' }), {
    VST3: '/home/test/.vst3',
    Standalone: '/home/test/.local/bin',
  });
  const winDefaults = defaultPaths({ platform: 'win32', home: 'C:\\Users\\Test', env: { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' } });
  assert.equal(winDefaults.VST3, 'C:\\Users\\Test\\AppData\\Local\\Programs\\Common\\VST3');
  assert.equal(winDefaults.Standalone, 'C:\\Users\\Test\\AppData\\Local\\Programs\\OpenVST Standalone');
});

test('provides standard install folder options including system VST3 and Standalone folders', () => {
  const win = standardPathOptions({ platform: 'win32', home: 'C:\\Users\\Test', env: { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' } });
  assert.equal(win.VST3[0].path, 'C:\\Users\\Test\\AppData\\Local\\Programs\\Common\\VST3');
  assert.equal(win.VST3[1].path, 'C:\\Program Files\\Common Files\\VST3');
  assert.equal(win.Standalone[0].path, 'C:\\Users\\Test\\AppData\\Local\\Programs\\OpenVST Standalone');
  assert.equal(win.Standalone[1].path, 'C:\\Program Files\\OpenVST Standalone');

  const mac = standardPathOptions({ platform: 'darwin', home: '/home/test' });
  assert.equal(mac.VST3[0].path, '/home/test/Library/Audio/Plug-Ins/VST3');
  assert.equal(mac.VST3[1].path, '/Library/Audio/Plug-Ins/VST3');
  assert.equal(mac.AU[0].path, '/home/test/Library/Audio/Plug-Ins/Components');
  assert.equal(mac.AU[1].path, '/Library/Audio/Plug-Ins/Components');
  assert.equal(mac.Standalone[0].path, '/home/test/Applications');
  assert.equal(mac.Standalone[1].path, '/Applications');

  const linux = standardPathOptions({ platform: 'linux', home: '/home/test' });
  assert.equal(linux.VST3[0].path, '/home/test/.vst3');
  assert.equal(linux.VST3[1].path, '/usr/lib/vst3');
  assert.equal(linux.Standalone[0].path, '/home/test/.local/bin');
  assert.equal(linux.Standalone[1].path, '/usr/local/bin');
});

test('installs selected formats, persists versions, replaces them and removes only managed bundles', async (t) => {
  const f = await fixture(t);
  assert.deepEqual(await f.installer.detect(plugin), []);
  const installed = await f.installer.install({ plugin, tag: 'v1', formats: ['VST3', 'AU'], ...await f.archive() });
  assert.equal(installed.length, 2);
  assert.ok(installed.every((item) => item.managed && item.version === 'v1'));
  const restarted = new Installer({ dataDir: f.dataDir, paths: f.paths, platform: 'darwin', home: f.root });
  assert.deepEqual(await restarted.detect(plugin), installed);
  await writeFile(path.join(f.paths.VST3, 'keep.txt'), 'unrelated');
  await restarted.install({ plugin, tag: 'v2', formats: ['VST3'], ...await f.archive('v2') });
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v2');
  assert.equal((await restarted.detect(plugin)).find((entry) => entry.format === 'AU').version, 'v1');
  await restarted.uninstall({ plugin, formats: ['VST3'] });
  assert.equal(await readFile(path.join(f.paths.VST3, 'keep.txt'), 'utf8'), 'unrelated');
  assert.deepEqual((await restarted.detect(plugin)).map((entry) => entry.format), ['AU']);
});

test('installs root bundles and Windows VST3 files', async (t) => {
  const f = await fixture(t, { platform: 'win32' });
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive('v1', [['Test.vst3', 'binary']]) });
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3'), 'utf8'), 'binary');
});

test('rejects checksum mismatch or missing digest before touching an installed plugin', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  await assert.rejects(f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], ...await f.archive('v2'), digest: `sha256:${'0'.repeat(64)}` }), /checksum|digest/i);
  await assert.rejects(f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], archivePath: (await f.archive('v2')).archivePath, digest: null }), /checksum|digest/i);
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v1');
});

test('detects existing external bundles with unknown version and refuses overwrite or removal', async (t) => {
  const f = await fixture(t);
  await mkdir(path.join(f.paths.VST3, 'Test.vst3'), { recursive: true });
  await writeFile(path.join(f.paths.VST3, 'Test.vst3', 'external'), 'keep');
  assert.deepEqual(await f.installer.detect(plugin), [{ format: 'VST3', version: null, path: path.join(f.paths.VST3, 'Test.vst3'), managed: false }]);
  await assert.rejects(f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() }), /unmanaged|untracked|existing/i);
  await f.installer.uninstall({ plugin, formats: ['VST3'] });
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3', 'external'), 'utf8'), 'keep');
});

test('keeps ownership of the original location after settings change', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const moved = path.join(f.root, 'new-vst3');
  f.installer.setPaths({ VST3: moved });
  assert.equal((await f.installer.detect(plugin))[0].path, path.join(f.paths.VST3, 'Test.vst3'));
  await f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], ...await f.archive('v2') });
  assert.equal((await f.installer.detect(plugin))[0].path, path.join(moved, 'Test.vst3'));
  await assert.rejects(stat(path.join(f.paths.VST3, 'Test.vst3')), { code: 'ENOENT' });
  await f.installer.uninstall({ plugin, formats: ['VST3'] });
  await assert.rejects(stat(path.join(moved, 'Test.vst3')), { code: 'ENOENT' });
});

test('does not trust arbitrary paths injected into a receipt', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const victim = path.join(f.root, 'important');
  await mkdir(victim); await writeFile(path.join(victim, 'keep'), 'safe');
  const receiptPath = path.join(f.dataDir, 'receipts.json');
  const receipts = JSON.parse(await readFile(receiptPath, 'utf8'));
  receipts.installs['test-plugin:VST3'].path = victim;
  await writeFile(receiptPath, JSON.stringify(receipts));
  await assert.rejects(f.installer.uninstall({ plugin, formats: ['VST3'] }), /receipt|record|path/i);
  assert.equal(await readFile(path.join(victim, 'keep'), 'utf8'), 'safe');
});

test('does not remove a bundle replaced externally after installation', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const bundle = path.join(f.paths.VST3, 'Test.vst3');
  await rename(bundle, path.join(f.root, 'old-bundle'));
  await mkdir(bundle); await writeFile(path.join(bundle, 'external'), 'safe');
  assert.equal((await f.installer.detect(plugin))[0].managed, false);
  await assert.rejects(f.installer.uninstall({ plugin, formats: ['VST3'] }), /changed|ownership|managed|external/i);
  assert.equal(await readFile(path.join(bundle, 'external'), 'utf8'), 'safe');
});

test('rolls replacement back when saving the receipt fails', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3', 'AU'], ...await f.archive() });
  const receiptPath = path.join(f.dataDir, 'receipts.json');
  const originalRename = fs.rename;
  t.mock.method(fs, 'rename', async (source, destination) => {
    if (destination === receiptPath) {
      assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v2');
      assert.equal(await readFile(path.join(f.paths.AU, 'Test.component/Contents/MacOS/Test'), 'utf8'), 'v2');
      throw new Error('Receipt write failed: simulated disk error');
    }
    return originalRename(source, destination);
  });
  await assert.rejects(f.installer.install({ plugin, tag: 'v2', formats: ['VST3', 'AU'], ...await f.archive('v2') }), /receipt/i);
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v1');
  assert.equal(await readFile(path.join(f.paths.AU, 'Test.component/Contents/MacOS/Test'), 'utf8'), 'v1');
  assert.ok((await f.installer.detect(plugin)).every((item) => item.version === 'v1'));
  assert.deepEqual(await readdir(f.paths.VST3), ['Test.vst3']);
});

test('rejects an archive missing requested formats without partial installation', async (t) => {
  const f = await fixture(t);
  await assert.rejects(f.installer.install({ plugin, tag: 'v1', formats: ['VST3', 'AU'], ...await f.archive('v1', [['Test.vst3/Contents/MacOS/Test', 'v1']]) }), /AU|component|missing/i);
  assert.deepEqual(await f.installer.detect(plugin), []);
});

test('rejects duplicate allowlisted bundles in different archive folders', async (t) => {
  const f = await fixture(t);
  await assert.rejects(f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive('v1', [['one/Test.vst3/file', 'one'], ['two/Test.vst3/file', 'two']]) }), /multiple|ambiguous|duplicate/i);
});

test('detects bundles safely when receipts are corrupt and blocks mutations', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  await writeFile(path.join(f.dataDir, 'receipts.json'), '{broken');
  assert.equal((await f.installer.detect(plugin))[0].managed, false);
  await assert.rejects(f.installer.uninstall({ plugin, formats: ['VST3'] }), /receipt|records/i);
  await assert.rejects(f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], ...await f.archive('v2') }), /receipt|records/i);
});

test('rejects AU on non-macOS platforms', async (t) => {
  const f = await fixture(t, { platform: 'linux' });
  await assert.rejects(f.installer.install({ plugin, tag: 'v1', formats: ['AU'], ...await f.archive() }), /AU|macOS|unsupported/i);
});

test('refuses a managed path redirected through a symlink', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  await rename(f.paths.VST3, path.join(f.root, 'original'));
  const outside = path.join(f.root, 'outside');
  await mkdir(path.join(outside, 'Test.vst3'), { recursive: true });
  await writeFile(path.join(outside, 'Test.vst3', 'keep'), 'safe');
  const symlinkType = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(outside, f.paths.VST3, symlinkType);
  await assert.rejects(f.installer.uninstall({ plugin, formats: ['VST3'] }), /path|changed|symlink|ownership/i);
  assert.equal(await readFile(path.join(outside, 'Test.vst3', 'keep'), 'utf8'), 'safe');
});

test('restores removed bundles when persisting the removal fails', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3', 'AU'], ...await f.archive() });
  const originalRename = fs.rename;
  t.mock.method(fs, 'rename', async (source, destination) => {
    if (destination === path.join(f.dataDir, 'receipts.json')) throw new Error('Receipt disk error');
    return originalRename(source, destination);
  });
  await assert.rejects(f.installer.uninstall({ plugin, formats: ['VST3', 'AU'] }), /receipt/i);
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v1');
  assert.equal(await readFile(path.join(f.paths.AU, 'Test.component/Contents/MacOS/Test'), 'utf8'), 'v1');
  assert.ok((await f.installer.detect(plugin)).every((item) => item.managed && item.version === 'v1'));
});

test('reports a committed installation accurately when obsolete backup cleanup fails', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const originalRm = fs.rm;
  const mock = t.mock.method(fs, 'rm', async (filename, options) => {
    if (path.basename(filename).startsWith('.openvstmanager-backup-')) throw new Error('Backup cleanup unavailable');
    return originalRm(filename, options);
  });
  const result = await f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], ...await f.archive('v2') });
  assert.equal(result[0].version, 'v2');
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v2');
  mock.mock.restore();
});

test('rejects a receipt pointed at a different allowlisted bundle without its ownership identity', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const victimRoot = path.join(f.root, 'external');
  await mkdir(path.join(victimRoot, 'Test.vst3'), { recursive: true });
  await writeFile(path.join(victimRoot, 'Test.vst3', 'keep'), 'safe');
  const receiptPath = path.join(f.dataDir, 'receipts.json');
  const receipts = JSON.parse(await readFile(receiptPath, 'utf8'));
  Object.assign(receipts.installs['test-plugin:VST3'], { root: victimRoot, path: path.join(victimRoot, 'Test.vst3') });
  await writeFile(receiptPath, JSON.stringify(receipts));
  await assert.rejects(f.installer.uninstall({ plugin, formats: ['VST3'] }), /ownership|changed/i);
  assert.equal(await readFile(path.join(victimRoot, 'Test.vst3', 'keep'), 'utf8'), 'safe');
});

for (const operation of ['install', 'uninstall']) for (const committed of [false, true]) {
  test(`recovers a terminated ${operation} process ${committed ? 'after' : 'before'} receipt commit`, async (t) => {
    const f = await fixture(t);
    await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
    const archive = await f.archive('v2');
    const script = `
      import fs from 'node:fs/promises';
      import path from 'node:path';
      import { Installer } from ${JSON.stringify(new URL('../core/installer.mjs', import.meta.url).href)};
      const options = JSON.parse(process.argv[1]);
      const originalRename = fs.rename;
      fs.rename = async (source, destination) => {
        await originalRename(source, destination);
        const receipt = destination === path.join(options.dataDir, 'receipts.json');
        const bundle = options.operation === 'install'
          ? destination === path.join(options.paths.VST3, 'Test.vst3')
          : path.basename(path.dirname(destination)).startsWith('.openvstmanager-backup-');
        if (options.committed ? receipt : bundle) process.exit(73);
      };
      const installer = new Installer({ ...options, plugins: [options.plugin] });
      await installer[options.operation]({ plugin: options.plugin, formats: ['VST3'], tag: 'v2', ...options.archive });
      throw new Error('Expected to terminate at the transaction boundary');
    `;
    await assert.rejects(promisify(execFile)(process.execPath, ['--input-type=module', '-e', script, JSON.stringify({ dataDir: f.dataDir, paths: f.paths, platform: 'darwin', home: f.root, plugin, operation, committed, archive })]), { code: 73 });
    const restarted = new Installer({ dataDir: f.dataDir, paths: f.paths, platform: 'darwin', plugins: [plugin] });
    const [first, concurrent] = await Promise.all([restarted.detect(plugin), restarted.detect(plugin)]);
    assert.deepEqual(first, concurrent);
    if (operation === 'uninstall' && committed) {
      assert.deepEqual(first, []);
    } else {
      assert.equal(first[0].managed, true);
      assert.equal(first[0].version, committed ? 'v2' : 'v1');
      assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), committed ? 'v2' : 'v1');
    }
    await assert.rejects(stat(path.join(f.dataDir, 'transaction.json')), { code: 'ENOENT' });
    assert.ok((await readdir(f.paths.VST3)).every((entry) => !entry.startsWith('.openvstmanager-')));
  });
}

test('can reinstall when an old managed plugin folder was removed externally', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  await rm(f.paths.VST3, { recursive: true });
  f.installer.setPaths({ VST3: path.join(f.root, 'replacement-folder') });
  const result = await f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], ...await f.archive('v2') });
  assert.equal(result[0].version, 'v2');
  assert.equal(result[0].managed, true);
});

test('can remove stale ownership when the whole managed folder is missing', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  await rm(f.paths.VST3, { recursive: true });
  assert.deepEqual(await f.installer.uninstall({ plugin, formats: ['VST3'] }), []);
});

test('recovery refuses journal directories containing unrelated files', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const record = JSON.parse(await readFile(path.join(f.dataDir, 'receipts.json'), 'utf8')).installs['test-plugin:VST3'];
  const directory = path.join(f.paths.VST3, '.openvstmanager-backup-ABC123');
  await mkdir(directory);
  await writeFile(path.join(directory, 'unrelated'), 'safe');
  const info = await stat(directory);
  await writeFile(path.join(f.dataDir, 'transaction.json'), JSON.stringify({ version: 1, id: '11111111-1111-1111-1111-111111111111',
    directories: [{ path: directory, root: f.paths.VST3, identity: { dev: info.dev, ino: info.ino } }],
    changes: [{ key: 'test-plugin:VST3', previous: record, next: null, prepared: null, backup: path.join(directory, 'Test.vst3') }],
  }));
  const restarted = new Installer({ dataDir: f.dataDir, paths: f.paths, platform: 'darwin', plugins: [plugin] });
  await assert.rejects(restarted.detect(plugin), /recovery|journal|unrelated/i);
  assert.equal(await readFile(path.join(directory, 'unrelated'), 'utf8'), 'safe');
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v1');
});

test('removes plugins when backup directory file IDs exceed Number precision', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const originalLstat = fs.lstat;
  t.mock.method(fs, 'lstat', async (filename, options) => {
    const info = await originalLstat(filename, options);
    if (path.basename(filename).startsWith('.openvstmanager-backup-')) {
      const ino = (1n << 60n) + BigInt(info.ino);
      info.ino = options?.bigint ? ino : Number(ino);
    }
    return info;
  });
  assert.deepEqual(await f.installer.uninstall({ plugin, formats: ['VST3'] }), []);
  await assert.rejects(stat(path.join(f.paths.VST3, 'Test.vst3')), { code: 'ENOENT' });
});

test('preserves exact large file identities and rejects adjacent identities rounded to the same Number', async (t) => {
  const f = await fixture(t);
  const originalLstat = fs.lstat;
  t.mock.method(fs, 'lstat', async (filename, options) => {
    const info = await originalLstat(filename, options);
    const ino = (1n << 60n) + (BigInt(info.ino) % (1n << 48n)) * 256n;
    info.ino = options?.bigint ? ino : Number(ino);
    return info;
  });
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const receiptPath = path.join(f.dataDir, 'receipts.json');
  const receipts = JSON.parse(await readFile(receiptPath, 'utf8'));
  const record = receipts.installs['test-plugin:VST3'];
  const actual = await originalLstat(record.path, { bigint: true });
  assert.equal(record.identity.ino, ((1n << 60n) + (actual.ino % (1n << 48n)) * 256n).toString());
  const adjacent = (BigInt(record.identity.ino) + 1n).toString();
  assert.equal(Number(adjacent), Number(record.identity.ino));
  record.identity.ino = adjacent;
  await writeFile(receiptPath, JSON.stringify(receipts));
  assert.equal((await f.installer.detect(plugin))[0].managed, false);
  await assert.rejects(f.installer.uninstall({ plugin, formats: ['VST3'] }), /ownership|changed/i);
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v1');
});

test('still recognizes and removes installations recorded with safe numeric identities', async (t) => {
  const f = await fixture(t);
  const originalLstat = fs.lstat;
  t.mock.method(fs, 'lstat', async (filename, options) => {
    const info = await originalLstat(filename, options);
    for (const field of ['dev', 'ino']) {
      const value = BigInt(info[field]) % (1n << 48n);
      info[field] = options?.bigint ? value : Number(value);
    }
    return info;
  });
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const receiptPath = path.join(f.dataDir, 'receipts.json');
  const receipts = JSON.parse(await readFile(receiptPath, 'utf8'));
  const identity = receipts.installs['test-plugin:VST3'].identity;
  identity.dev = Number(identity.dev);
  identity.ino = Number(identity.ino);
  await writeFile(receiptPath, JSON.stringify(receipts));
  const restarted = new Installer({ dataDir: f.dataDir, paths: f.paths, platform: 'darwin', plugins: [plugin] });
  assert.equal((await restarted.detect(plugin))[0].managed, true);
  assert.deepEqual(await restarted.uninstall({ plugin, formats: ['VST3'] }), []);
});


test('can overwrite an existing unmanaged plugin when overwrite option is true', async (t) => {
  const f = await fixture(t);
  await mkdir(path.join(f.paths.VST3, 'Test.vst3'), { recursive: true });
  await writeFile(path.join(f.paths.VST3, 'Test.vst3', 'external'), 'unmanaged');
  assert.deepEqual(await f.installer.detect(plugin), [{ format: 'VST3', version: null, path: path.join(f.paths.VST3, 'Test.vst3'), managed: false }]);
  
  const result = await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], overwrite: true, ...await f.archive() });
  assert.equal(result.length, 1);
  assert.equal(result[0].managed, true);
  assert.equal(result[0].version, 'v1');
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v1');
});

test('can overwrite a previously managed plugin whose bundle was replaced externally when overwrite is true', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive('v1') });
  const bundle = path.join(f.paths.VST3, 'Test.vst3');
  await rm(bundle, { recursive: true, force: true });
  await mkdir(bundle, { recursive: true });
  await writeFile(path.join(bundle, 'external'), 'rebuilt-locally');
  assert.equal((await f.installer.detect(plugin))[0].managed, false);
  await assert.rejects(f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], ...await f.archive('v2') }), /ownership|changed/i);
  const result = await f.installer.install({ plugin, tag: 'v2', formats: ['VST3'], overwrite: true, ...await f.archive('v2') });
  assert.equal(result.length, 1);
  assert.equal(result[0].managed, true);
  assert.equal(result[0].version, 'v2');
  assert.equal(await readFile(path.join(bundle, 'Contents/MacOS/Test'), 'utf8'), 'v2');
});

test('can move an installed plugin to a new directory', async (t) => {
  const f = await fixture(t);
  await f.installer.install({ plugin, tag: 'v1', formats: ['VST3'], ...await f.archive() });
  const newDir = path.join(f.root, 'new-vst3');
  f.installer.setPaths({ VST3: newDir });
  
  const result = await f.installer.move({ plugin, formats: ['VST3'] });
  assert.equal(result.length, 1);
  assert.equal(result[0].managed, true);
  assert.equal(result[0].path, path.join(newDir, 'Test.vst3'));
  assert.equal(await readFile(path.join(newDir, 'Test.vst3/Contents/MacOS/Test'), 'utf8'), 'v1');
  await assert.rejects(stat(path.join(f.paths.VST3, 'Test.vst3')), { code: 'ENOENT' });
});

test('can uninstall an unmanaged plugin when unmanaged option is true', async (t) => {
  const f = await fixture(t);
  await mkdir(path.join(f.paths.VST3, 'Test.vst3'), { recursive: true });
  await writeFile(path.join(f.paths.VST3, 'Test.vst3', 'external'), 'unmanaged');
  assert.deepEqual(await f.installer.detect(plugin), [{ format: 'VST3', version: null, path: path.join(f.paths.VST3, 'Test.vst3'), managed: false }]);

  assert.deepEqual(await f.installer.uninstall({ plugin, formats: ['VST3'], unmanaged: true }), []);
  await assert.rejects(stat(path.join(f.paths.VST3, 'Test.vst3')), { code: 'ENOENT' });
});

test('detects bundle version from moduleinfo.json in unmanaged plugin', async (t) => {
  const f = await fixture(t);
  const bundle = path.join(f.paths.VST3, 'Test.vst3');
  await mkdir(path.join(bundle, 'Contents', 'Resources'), { recursive: true });
  await writeFile(path.join(bundle, 'Contents', 'Resources', 'moduleinfo.json'), JSON.stringify({ Name: 'Test', Version: '1.4.2' }));
  const detected = await f.installer.detect(plugin);
  assert.equal(detected.length, 1);
  assert.equal(detected[0].managed, false);
  assert.equal(detected[0].version, 'v1.4.2');
});

test('resolves historical receipts under an alias and migrates receipt', async (t) => {
  const aliasPlugin = { id: 'new-name', aliases: ['old-name'], bundleNames: { VST3: ['Test.vst3', 'OldTest.vst3'] } };
  const f = await fixture(t);
  const installer = new Installer({ dataDir: f.dataDir, paths: f.paths, platform: 'darwin', plugins: [aliasPlugin] });
  
  // Create an installed bundle on disk
  const bundle = path.join(f.paths.VST3, 'Test.vst3');
  await mkdir(path.join(bundle, 'Contents'), { recursive: true });
  await writeFile(path.join(bundle, 'Contents', 'Test'), 'v1');
  const fileStat = await stat(bundle, { bigint: true });
  
  // Write a receipt under the old alias
  await mkdir(f.dataDir, { recursive: true });
  await writeFile(path.join(f.dataDir, 'receipts.json'), JSON.stringify({
    version: 1,
    installs: {
      'old-name:VST3': {
        pluginId: 'old-name',
        format: 'VST3',
        bundleName: 'Test.vst3',
        path: bundle,
        root: f.paths.VST3,
        version: 'v1.0.0',
        identity: { dev: String(fileStat.dev), ino: String(fileStat.ino) }
      }
    }
  }));

  const detected = await installer.detect(aliasPlugin);
  assert.equal(detected.length, 1);
  assert.equal(detected[0].managed, true);
  assert.equal(detected[0].version, 'v1.0.0');

  // Verify receipts.json was migrated to canonical key
  const receipts = JSON.parse(await readFile(path.join(f.dataDir, 'receipts.json'), 'utf8'));
  assert.equal(receipts.installs['old-name:VST3'], undefined);
  assert.ok(receipts.installs['new-name:VST3']);
  assert.equal(receipts.installs['new-name:VST3'].pluginId, 'new-name');
  assert.equal(receipts.installs['new-name:VST3'].version, 'v1.0.0');
});

test('detects unmanaged VST3 versions from moduleinfo.json including 4-part Windows versions', async (t) => {
  const f = await fixture(t);
  const installer = new Installer({ dataDir: f.dataDir, paths: f.paths, platform: 'win32', plugins: [plugin] });
  const resources = path.join(f.paths.VST3, 'Test.vst3', 'Contents', 'Resources');
  await mkdir(resources, { recursive: true });
  await writeFile(path.join(resources, 'moduleinfo.json'), JSON.stringify({
    Name: 'Test',
    Version: '1.5.0.0',
    Classes: [{ Name: 'Test', Version: '0.0.0' }],
  }));

  const detected = await installer.detect(plugin);
  assert.equal(detected.length, 1);
  assert.equal(detected[0].managed, false);
  assert.equal(detected[0].version, 'v1.5.0');
});

test('setBackupFolder resets on whitespace and Windows locationMismatch ignores path casing', async (t) => {
  const f = await fixture(t);
  const winInstaller = new Installer({ dataDir: f.dataDir, paths: f.paths, backupFolder: '   ', platform: 'win32', plugins: [plugin] });
  assert.equal(winInstaller.backupFolder, path.join(f.dataDir, 'backups'));
  await winInstaller.install({ plugin, tag: 'v1.0.0', formats: ['VST3'], ...await f.archive('v1.0.0', [['package/VST3/Test.vst3/Contents/x86_64-win/Test.vst3', 'v1.0.0']]) });
  const oppositeCase = f.paths.VST3.replace(/[a-z]/gi, ch => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()));
  winInstaller.setPaths({ VST3: ` ${oppositeCase} ` });
  const detected = await winInstaller.detect(plugin);
  assert.equal(detected.length, 1);
  assert.equal(detected[0].managed, true);
  if (process.platform === 'win32') {
    assert.equal(detected[0].locationMismatch, undefined);
  }
});

test('external backup preserves symlinks verbatim instead of resolving targets', async (t) => {
  const f = await fixture(t);
  const backupFolder = path.join(f.root, 'external-backups');
  const installer = new Installer({ dataDir: f.dataDir, paths: f.paths, backupFolder, platform: 'darwin', home: f.root, plugins: [plugin] });
  const secretFile = path.join(f.root, 'outside-secret.txt');
  await writeFile(secretFile, 'top-secret');

  const bundle = path.join(f.paths.VST3, 'Test.vst3');
  await mkdir(path.join(bundle, 'Contents'), { recursive: true });
  await symlink(secretFile, path.join(bundle, 'Contents', 'leak.txt'));

  await installer.uninstall({ plugin, formats: ['VST3'], unmanaged: true });

  const backedUpLink = path.join(backupFolder, 'test-plugin-unmanaged', 'Test.vst3', 'Contents', 'leak.txt');
  const linkInfo = await fs.lstat(backedUpLink);
  assert.equal(linkInfo.isSymbolicLink(), true);
});

test('rejects stub or empty VST3 bundles missing a compiled binary', async (t) => {
  const f = await fixture(t, { platform: 'win32' });
  await assert.rejects(
    f.installer.install({ plugin, tag: 'v1.0.0', formats: ['VST3'], ...await f.archive('v1.0.0', [['package/Test.vst3/desktop.ini', '[.ShellClassInfo]\r\n']]) }),
    /incomplete|missing plugin binary/i,
  );
  await assert.rejects(
    f.installer.install({ plugin, tag: 'v1.0.0', formats: ['VST3'], ...await f.archive('v1.0.0', [['Test.vst3', '']]) }),
    /empty/i,
  );
  assert.deepEqual(await f.installer.detect(plugin), []);
  const installed = await f.installer.install({
    plugin,
    tag: 'v1.0.1',
    formats: ['VST3'],
    ...await f.archive('v1.0.1', [['package/Test.vst3/Contents/x86_64-win/Test.vst3', 'binary']]),
  });
  assert.equal(installed.length, 1);
  assert.equal(installed[0].version, 'v1.0.1');
});

test('installs, updates, detects, and removes Standalone across Windows (.exe), macOS (.app), and Linux (binary)', async (t) => {
  const win = await fixture(t, { platform: 'win32' });
  const winInstall = await win.installer.install({
    plugin,
    tag: 'v1.2.0',
    formats: ['VST3', 'Standalone'],
    ...await win.archive('v1.2.0', [
      ['Test-Windows/Test.vst3/Contents/x86_64-win/Test.vst3', 'vst3-bin'],
      ['Test-Windows/Test.exe', 'mz-standalone'],
    ]),
  });
  assert.deepEqual(winInstall.map((i) => i.format), ['VST3', 'Standalone']);
  assert.equal(await readFile(path.join(win.paths.Standalone, 'Test.exe'), 'utf8'), 'mz-standalone');

  // Unmanaged Windows .exe PE ProductVersion introspection
  await win.installer.uninstall({ plugin, formats: ['Standalone'] });
  const pePayload = Buffer.concat([
    Buffer.from('MZ-stub'),
    Buffer.from('ProductVersion\0\0', 'utf16le'),
    Buffer.from('2.3.4\0', 'utf16le'),
  ]);
  await writeFile(path.join(win.paths.Standalone, 'Test.exe'), pePayload);
  const winDetected = await win.installer.detect(plugin);
  const unmanagedExe = winDetected.find((i) => i.format === 'Standalone');
  assert.equal(unmanagedExe.managed, false);
  assert.equal(unmanagedExe.version, 'v2.3.4');

  // macOS 3-format atomic transaction (VST3 + AU + Standalone .app)
  const mac = await fixture(t, { platform: 'darwin' });
  const macInstall = await mac.installer.install({
    plugin,
    tag: 'v1.3.0',
    formats: ['VST3', 'AU', 'Standalone'],
    ...await mac.archive('v1.3.0', [
      ['Test-macOS/Test.vst3/Contents/MacOS/Test', 'vst3-mac'],
      ['Test-macOS/Test.component/Contents/MacOS/Test', 'au-mac'],
      ['Test-macOS/Test.app/Contents/MacOS/Test', 'app-mac'],
    ]),
  });
  assert.deepEqual(macInstall.map((i) => i.format), ['VST3', 'AU', 'Standalone']);
  assert.equal(await readFile(path.join(mac.paths.Standalone, 'Test.app/Contents/MacOS/Test'), 'utf8'), 'app-mac');

  // Linux standalone binary ignoring outer folder sharing the same stem name
  const linux = await fixture(t, { platform: 'linux' });
  const linuxInstall = await linux.installer.install({
    plugin,
    tag: 'v1.4.0',
    formats: ['VST3', 'Standalone'],
    ...await linux.archive('v1.4.0', [
      ['Test/Test.vst3/Contents/x86_64-linux/Test.so', 'vst3-so'],
      ['Test/Test', 'elf-standalone'],
    ]),
  });
  assert.deepEqual(linuxInstall.map((i) => i.format), ['VST3', 'Standalone']);
  assert.equal(await readFile(path.join(linux.paths.Standalone, 'Test'), 'utf8'), 'elf-standalone');
});

test('createDesktopShortcuts writes Windows .lnk shortcuts and only removes matching plugin targets', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'openvst-shortcuts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const desktopDir = path.join(root, 'Desktop');
  const exePath = path.join(root, 'Standalone', 'Test.exe');
  const unrelatedExe = path.join(root, 'Other', 'Notepad.exe');
  const written = new Map();
  const shortcuts = createDesktopShortcuts({
    desktopDir,
    writeShortcut: (shortcutPath, options) => {
      written.set(shortcutPath, options);
      return true;
    },
    readShortcut: (shortcutPath) => written.get(shortcutPath),
  });
  const namedPlugin = { ...plugin, name: 'Test Synth' };

  const shortcutPath = await shortcuts.ensure({ plugin: namedPlugin, targetPath: exePath });
  assert.equal(shortcutPath, path.join(desktopDir, 'Test Synth.lnk'));
  assert.deepEqual(written.get(shortcutPath), {
    target: path.resolve(exePath),
    cwd: path.dirname(path.resolve(exePath)),
    icon: path.resolve(exePath),
    iconIndex: 0,
    description: 'Test Synth',
  });

  // Unrelated shortcut sharing the filename is never removed
  await writeFile(shortcutPath, 'stub-lnk');
  written.set(shortcutPath, { target: path.resolve(unrelatedExe) });
  assert.equal(await shortcuts.remove({ plugin: namedPlugin, targetPath: exePath }), false);
  assert.equal(await readFile(shortcutPath, 'utf8'), 'stub-lnk');

  // Matching plugin .exe target is removed cleanly
  written.set(shortcutPath, { target: path.resolve(exePath) });
  assert.equal(await shortcuts.remove({ plugin: namedPlugin, targetPath: exePath }), true);
  await assert.rejects(() => stat(shortcutPath));

  // Unsafe plugin names and non-.exe targets are rejected
  await assert.rejects(() => shortcuts.ensure({ plugin: { ...plugin, name: '../escape' }, targetPath: exePath }));
  await assert.rejects(() => shortcuts.ensure({ plugin: namedPlugin, targetPath: path.join(root, 'Test.vst3') }));
});

test('detects unmanaged plugins nested one subfolder deep and refreshes mtime on install', async (t) => {
  const f = await fixture(t, { platform: 'win32' });
  const nestedResources = path.join(f.paths.VST3, 'ExtractedArchive', 'Test.vst3', 'Contents', 'Resources');
  await mkdir(nestedResources, { recursive: true });
  await writeFile(path.join(nestedResources, 'moduleinfo.json'), JSON.stringify({ Name: 'Test', Version: '1.6.0' }));

  const detected = await f.installer.detect(plugin);
  assert.equal(detected.length, 1);
  assert.equal(detected[0].managed, false);
  assert.equal(detected[0].version, 'v1.6.0');
  assert.equal(detected[0].path, path.join(f.paths.VST3, 'ExtractedArchive', 'Test.vst3'));

  const beforeInstall = Date.now() - 2000;
  const installed = await f.installer.install({
    plugin,
    tag: 'v1.7.0',
    formats: ['VST3'],
    ...await f.archive('v1.7.0', [['package/Test.vst3/Contents/x86_64-win/Test.vst3', 'fresh-binary']]),
  });
  const installedInfo = await stat(installed[0].path);
  assert.ok(installedInfo.mtimeMs >= beforeInstall, 'expected fresh mtime after install');
});

test('createDesktopShortcuts writes Linux .desktop launchers and removes only matching targets', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'openvst-linux-shortcuts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const desktopDir = path.join(root, 'Desktop');
  const binPath = path.join(root, 'bin', 'Test');
  const iconPath = path.join(root, 'icon.png');
  const shortcuts = createDesktopShortcuts({
    platform: 'linux',
    desktopDir,
    linuxIconPath: iconPath,
  });
  const namedPlugin = { ...plugin, name: 'Test Synth' };

  const shortcutPath = await shortcuts.ensure({ plugin: namedPlugin, targetPath: binPath });
  assert.equal(shortcutPath, path.join(desktopDir, 'Test Synth.desktop'));
  const entryText = await readFile(shortcutPath, 'utf8');
  assert.match(entryText, /^\[Desktop Entry\]/m);
  assert.match(entryText, /^Name=Test Synth$/m);
  assert.equal(entryText.includes(`Exec="${path.resolve(binPath)}"`), true);
  assert.equal(entryText.includes(`Icon=${path.resolve(iconPath)}`), true);
  assert.match(entryText, /^X-OpenVSTManager-Plugin=test-plugin$/m);

  // Unrelated .desktop file sharing the name is never removed
  await writeFile(shortcutPath, '[Desktop Entry]\nType=Application\nName=Test Synth\nExec="/usr/bin/unrelated"\n');
  assert.equal(await shortcuts.remove({ plugin: namedPlugin, targetPath: binPath }), false);

  // Matching plugin target is removed cleanly
  await shortcuts.ensure({ plugin: namedPlugin, targetPath: binPath });
  assert.equal(await shortcuts.remove({ plugin: namedPlugin, targetPath: binPath }), true);
  await assert.rejects(() => stat(shortcutPath));

  // When iconCacheDir + readable icon exist, persists icon out of asar/AppImage mounts
  const iconCacheDir = path.join(root, 'icon-cache');
  await writeFile(iconPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const cachedShortcuts = createDesktopShortcuts({
    platform: 'linux',
    desktopDir,
    iconCacheDir,
    linuxIconPath: iconPath,
  });
  const cachedPath = await cachedShortcuts.ensure({ plugin: namedPlugin, targetPath: binPath });
  const cachedText = await readFile(cachedPath, 'utf8');
  const expectedCachedIcon = path.join(iconCacheDir, 'openvst-manager.png');
  assert.equal(cachedText.includes(`Icon=${expectedCachedIcon}`), true);
  assert.equal((await readFile(expectedCachedIcon)).length, 8);

  // macOS returns null
  assert.equal(createDesktopShortcuts({ platform: 'darwin', desktopDir }), null);
});

test('inspectArchiveFormats detects contained formats and embedded bundle versions cleanly', async (t) => {
  const f = await fixture(t, { platform: 'win32' });
  const { archivePath } = await f.archive('v2.1.0', [
    ['Test/Test.vst3/Contents/x86_64-win/Test.vst3', 'vst3-binary'],
    ['Test/Test.vst3/Contents/Resources/moduleinfo.json', JSON.stringify({ Name: 'Test', Version: '2.1.0' })],
    ['Test/Test.exe', 'mz-standalone'],
  ]);
  const inspected = await inspectArchiveFormats(archivePath, plugin, 'win32');
  assert.deepEqual(inspected.formats, ['VST3', 'Standalone']);
  assert.equal(inspected.version, 'v2.1.0');

  const installed = await f.installer.install({
    plugin,
    tag: inspected.version,
    archivePath,
    formats: inspected.formats,
    overwrite: true,
    skipDigest: true,
  });
  assert.deepEqual(installed.map((item) => item.format), ['VST3', 'Standalone']);
  assert.equal(installed[0].version, 'v2.1.0');

  // Restoring directly from an unpacked backup directory preserves the backup and updates receipts
  const backupDir = path.join(f.root, 'backup-v1.9.0');
  const backupBinaryDir = path.join(backupDir, 'Test.vst3', 'Contents', 'x86_64-win');
  await mkdir(backupBinaryDir, { recursive: true });
  await writeFile(path.join(backupBinaryDir, 'Test.vst3'), 'restored-v190');
  const dirInspected = await inspectDirectoryFormats(backupDir, plugin, 'win32');
  assert.deepEqual(dirInspected.formats, ['VST3']);
  const restored = await f.installer.install({
    plugin,
    tag: 'v1.9.0',
    sourceDir: backupDir,
    formats: dirInspected.formats,
    overwrite: true,
  });
  const restoredVst3 = restored.find((item) => item.format === 'VST3');
  assert.equal(restoredVst3.version, 'v1.9.0');
  assert.equal(await readFile(path.join(f.paths.VST3, 'Test.vst3', 'Contents', 'x86_64-win', 'Test.vst3'), 'utf8'), 'restored-v190');
  assert.equal(await readFile(path.join(backupBinaryDir, 'Test.vst3'), 'utf8'), 'restored-v190');
});
