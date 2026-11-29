import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Minimatch, minimatch, match } = require('minimatch');

test('packaging resolves the glob matcher from this repository', () => {
  const lockfile = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url)));
  const matchers = Object.keys(lockfile.packages).filter((name) => name.endsWith('/minimatch'));
  assert.deepEqual(matchers, ['node_modules/minimatch']);
  assert.equal(lockfile.packages[matchers[0]].resolved, 'scripts/packaging-glob');
  assert.equal(require.resolve('minimatch'), require.resolve('../scripts/packaging-glob'));
});

test('package inclusion and exclusion patterns match files and partial directories', () => {
  const files = new Minimatch('dist/**/*.js', { dot: true });
  assert.equal(files.match('dist', true), true);
  assert.equal(files.match('dist/assets', true), true);
  assert.equal(files.match('dist/assets', false), false);
  assert.equal(files.match('dist/main.js'), true);
  assert.equal(files.match('dist/.assets/main.js'), true);
  assert.equal(files.match('test/main.js', true), false);
  assert.equal(files.match('dist/main.js.map'), false);

  const release = new Minimatch('!release{,/**/*}', { dot: true });
  assert.equal(release.negate, true);
  assert.equal(release.match('release'), false);
  assert.equal(release.match('release/win-unpacked/app.exe'), false);
  assert.equal(release.match('dist/main.js'), true);
  assert.equal(minimatch('node_modules/', '**/node_modules/**'), true);
  assert.equal(minimatch('dist', 'dist/**'), false);
  assert.equal(minimatch('dist/', 'dist/**'), true);
  assert.equal(minimatch('electron/main.mjs', 'electron/**'), true);
  assert.equal(minimatch('electron/helpers/worker.mjs', 'electron/**'), true);
  assert.deepEqual(match(['x.map', 'node_modules/x/index.d.ts', '.hidden', 'app.js'], '**/*.{map,d.ts}'), [
    'x.map', 'node_modules/x/index.d.ts',
  ]);
});

test('supports basename matching, hidden files and slash normalization', () => {
  assert.equal(minimatch('nested/addon.node', '*.node', { matchBase: true }), true);
  assert.equal(minimatch('nested/addon.node', '*.node'), false);
  assert.equal(minimatch('nested/.addon.node', '*.node', { matchBase: true }), false);
  assert.equal(minimatch('nested/.addon.node', '.*.node', { matchBase: true }), true);
  assert.equal(minimatch('dist/../main.js', '**/*.js', { dot: true }), false);
  assert.equal(minimatch('dist\\assets\\main.js', 'dist\\**\\*.js', { windowsPathsNoEscape: true }), true);
  assert.equal(minimatch('dist/app-1.js', 'dist/app-?.js'), true);
  assert.equal(minimatch('dist/app-12.js', 'dist/app-?.js'), false);
});
