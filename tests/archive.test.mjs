import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { extractArchive } from '../core/archive.mjs';

function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const { name, content = '', mode = 0o100644 } of entries) {
    const filename = Buffer.from(name), body = Buffer.from(content);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc32(body), 14); header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(body.length, 22); header.writeUInt16LE(filename.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50); record.writeUInt16LE(0x0314, 4); record.writeUInt16LE(20, 6);
    record.writeUInt32LE(crc32(body), 16); record.writeUInt32LE(body.length, 20);
    record.writeUInt32LE(body.length, 24); record.writeUInt16LE(filename.length, 28);
    record.writeUInt32LE((mode << 16) >>> 0, 38); record.writeUInt32LE(offset, 42);
    local.push(header, filename, body); central.push(record, filename);
    offset += header.length + filename.length + body.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

async function fixture(t, entries) {
  const root = await mkdtemp(path.join(tmpdir(), 'openvst-archive-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const archive = path.join(root, 'fixture.zip'), destination = path.join(root, 'stage');
  await writeFile(archive, zip(entries));
  return { root, archive, destination };
}

test('extracts nested bundles and preserves executable permissions', async (t) => {
  const f = await fixture(t, [{ name: 'package/VST3/Test.vst3/Contents/MacOS/Test', content: 'binary', mode: 0o100755 }]);
  await extractArchive(f.archive, f.destination);
  const binary = path.join(f.destination, 'package/VST3/Test.vst3/Contents/MacOS/Test');
  assert.equal(await readFile(binary, 'utf8'), 'binary');
  if (process.platform !== 'win32') assert.equal((await stat(binary)).mode & 0o777, 0o755);
});

test('extracts nested bundles with Windows backslash separators safely', async (t) => {
  const f = await fixture(t, [
    { name: 'Test.vst3\\Contents\\', content: '', mode: 0 },
    { name: 'Test.vst3\\Contents\\x86_64-win\\Test.vst3', content: 'dll', mode: 0 },
  ]);
  await extractArchive(f.archive, f.destination);
  const binary = path.join(f.destination, 'Test.vst3', 'Contents', 'x86_64-win', 'Test.vst3');
  assert.equal(await readFile(binary, 'utf8'), 'dll');
});

for (const name of ['../escape', '..\\escape', '/absolute', '\\absolute', 'C:/escape', 'C:\\escape', 'dir/../escape', 'dir\\..\\escape', 'dir/./escape', 'dir\\.\\escape', 'file:stream', 'dir/bad*name']) {
  test(`rejects unsafe archive path ${JSON.stringify(name)}`, async (t) => {
    const f = await fixture(t, [{ name, content: 'unsafe' }]);
    await assert.rejects(extractArchive(f.archive, f.destination), /path|filename|absolute|traversal|backslash/i);
    await assert.rejects(stat(path.join(f.root, 'escape')), { code: 'ENOENT' });
  });
}

for (const mode of [0o120777, 0o010644, 0o020644, 0o060644, 0o140644]) {
  test(`rejects symlinks and special files with mode ${mode.toString(8)}`, async (t) => {
    const f = await fixture(t, [{ name: 'link', content: '../outside', mode }]);
    await assert.rejects(extractArchive(f.archive, f.destination), /symlink|special|file type/i);
  });
}

test('refuses to extract through a preexisting directory symlink', async (t) => {
  const f = await fixture(t, [{ name: 'link/escape', content: 'unsafe' }]);
  await mkdir(f.destination);
  await mkdir(path.join(f.root, 'outside'));
  const symlinkType = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(path.join(f.root, 'outside'), path.join(f.destination, 'link'), symlinkType);
  await assert.rejects(extractArchive(f.archive, f.destination), /symlink|unsafe|empty/i);
  await assert.rejects(stat(path.join(f.root, 'outside', 'escape')), { code: 'ENOENT' });
});

test('rejects duplicate names that collide on case-insensitive filesystems', async (t) => {
  const f = await fixture(t, [{ name: 'File', content: 'one' }, { name: 'file', content: 'two' }]);
  await assert.rejects(extractArchive(f.archive, f.destination), /duplicate|collision/i);
});

for (const [limits, entries] of [
  [{ maxEntries: 1 }, [{ name: 'one' }, { name: 'two' }]],
  [{ maxTotalBytes: 5 }, [{ name: 'one', content: '123' }, { name: 'two', content: '456' }]],
  [{ maxFileBytes: 2 }, [{ name: 'one', content: '123' }]],
]) {
  test(`enforces extraction limit ${Object.keys(limits)[0]}`, async (t) => {
    const f = await fixture(t, entries);
    await assert.rejects(extractArchive(f.archive, f.destination, { limits }), /limit|large|many/i);
  });
}

test('rejects damaged file data even when declared sizes still match', async (t) => {
  const f = await fixture(t, [{ name: 'binary', content: 'original' }]);
  const bytes = await readFile(f.archive);
  bytes[30 + Buffer.byteLength('binary')] ^= 1;
  await writeFile(f.archive, bytes);
  await assert.rejects(extractArchive(f.archive, f.destination), /checksum/i);
});

test('rejects case collisions in parent directories', async (t) => {
  const f = await fixture(t, [{ name: 'Bundle/one', content: 'one' }, { name: 'bundle/two', content: 'two' }]);
  await assert.rejects(extractArchive(f.archive, f.destination), /collision|duplicate/i);
});

test('rejects a symlink used as the extraction root', async (t) => {
  const f = await fixture(t, [{ name: 'escape', content: 'unsafe' }]);
  const outside = path.join(f.root, 'outside');
  await mkdir(outside);
  const symlinkType = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(outside, f.destination, symlinkType);
  await assert.rejects(extractArchive(f.archive, f.destination), /symlink/i);
  await assert.rejects(stat(path.join(outside, 'escape')), { code: 'ENOENT' });
});


test('extracts .tar.gz archives with executable modes and blocks unsafe tar paths or symlinks', async (t) => {
  const { gzipSync } = await import('node:zlib');
  const buildTarGz = (entries) => {
    const blocks = entries.flatMap(({ name, content = '', mode = 0o644, type = '0' }) => {
      const body = Buffer.from(content);
      const header = Buffer.alloc(512, 0);
      header.write(name, 0, Math.min(100, Buffer.byteLength(name)), 'utf8');
      header.write(`${mode.toString(8).padStart(7, '0')}\0`, 100, 8, 'ascii');
      header.write('0000000\0', 108, 8, 'ascii');
      header.write('0000000\0', 116, 8, 'ascii');
      const entrySize = type === '5' ? 0 : body.length;
      header.write(`${entrySize.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
      header.write('00000000000\0', 136, 12, 'ascii');
      header.fill(0x20, 148, 156);
      header.write(type, 156, 1, 'ascii');
      header.write('ustar\0', 257, 6, 'ascii');
      header.write('00', 263, 2, 'ascii');
      const sum = header.reduce((acc, byte) => acc + byte, 0);
      header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
      if (type === '5' || body.length === 0) return [header];
      const pad = (512 - (body.length % 512)) % 512;
      const paddedBlocks = [header, body, Buffer.alloc(pad, 0)];
      return pad ? paddedBlocks : [header, body];
    });
    return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024, 0)]));
  };

  const root = await mkdtemp(path.join(tmpdir(), 'openvst-targz-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const archive = path.join(root, 'plugin-Linux.tar.gz');
  const stage = path.join(root, 'stage');
  await writeFile(archive, buildTarGz([
    { name: './OpenAM-R2/', type: '5', mode: 0o755 },
    { name: './OpenAM-R2/OpenAM-R2', content: 'elf-binary', mode: 0o755 },
    { name: 'OpenAM-R2/OpenAM-R2.vst3/Contents/x86_64-linux/OpenAM-R2.so', content: 'vst3-so', mode: 0o755 },
  ]));
  await extractArchive(archive, stage);
  const standalone = path.join(stage, 'OpenAM-R2', 'OpenAM-R2');
  assert.equal(await readFile(standalone, 'utf8'), 'elf-binary');
  if (process.platform !== 'win32') assert.equal((await stat(standalone)).mode & 0o777, 0o755);

  const traversal = path.join(root, 'traversal.tar.gz');
  await writeFile(traversal, buildTarGz([{ name: '../escape', content: 'bad' }]));
  await assert.rejects(extractArchive(traversal, path.join(root, 'stage2')), /unsafe archive path/i);

  const sym = path.join(root, 'symlink.tar.gz');
  await writeFile(sym, buildTarGz([{ name: 'OpenAM-R2/link', type: '2' }]));
  await assert.rejects(extractArchive(sym, path.join(root, 'stage3')), /symlink|special/i);

  const longPath = `OpenAM-R2/${'nested-bundle-segment/'.repeat(6)}Deep.so`;
  const paxPayload = ` path=${longPath}\n`;
  const rawPaxLength = Buffer.byteLength(paxPayload) + 3;
  const paxLength = Buffer.byteLength(`${rawPaxLength}${paxPayload}`);
  const paxEntry = `${paxLength}${paxPayload}`;
  const gnuLongName = `OpenAM-R2/${'gnu-long-folder/'.repeat(7)}Long.so`;
  const extendedArchive = path.join(root, 'extended.tar.gz');
  const extendedStage = path.join(root, 'stage4');
  await writeFile(extendedArchive, buildTarGz([
    { name: './', type: '5', mode: 0o755 },
    { name: 'PaxHeader', content: paxEntry, type: 'x', mode: 0o644 },
    { name: 'truncated-pax', content: 'pax-payload', mode: 0o755 },
    { name: '././@LongLink', content: `${gnuLongName}\0`, type: 'L', mode: 0o644 },
    { name: 'truncated-gnu', content: 'gnu-payload', mode: 0o755 },
  ]));
  await extractArchive(extendedArchive, extendedStage);
  assert.equal(await readFile(path.join(extendedStage, longPath), 'utf8'), 'pax-payload');
  assert.equal(await readFile(path.join(extendedStage, gnuLongName), 'utf8'), 'gnu-payload');
});
