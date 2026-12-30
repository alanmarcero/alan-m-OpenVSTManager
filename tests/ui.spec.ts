import { test as base, expect, type Page } from '@playwright/test';
import catalog from '../catalog.json' with { type: 'json' };
import todayNotes from './fixtures/today-release-notes.json' with { type: 'json' };
import type { ManagerState, PluginFormat, PluginType } from '../src/types';

interface RecordedOperation {
  kind: 'install' | 'uninstall';
  id: string;
  formats: PluginFormat[];
  tag?: string;
  overwrite?: boolean;
}

declare global {
  interface Window {
    __managerTest: { state: ManagerState; calls: RecordedOperation[]; failInstall: boolean };
  }
}

const TEST_SCREENSHOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAD0lEQVR4nGNg+M/A8J+BAAYSAQM3K07jAAAAAElFTkSuQmCC';

const initialState: ManagerState = {
  platform: 'darwin', arch: 'arm64', appVersion: '0.1.0',
  lastChecked: '2026-10-21T12:00:00Z', offline: false,
  settings: {
    includePrereleases: false,
    autoCheckAppUpdates: true,
    showNotesAfterUpdate: true,
    paths: { VST3: '/tmp/openvst-test/VST3', AU: '/tmp/openvst-test/Components', Standalone: '/tmp/openvst-test/Applications' },
    backupFolder: '/tmp/openvst-test/backups',
    preferredFormats: ['VST3', 'AU'],
    pluginFormats: {},
    createDesktopShortcuts: false,
    groupDesktopShortcuts: {},
    pluginDesktopShortcuts: {},
    hasGithubToken: false,
  },
  pathOptions: {
    VST3: [{ label: 'User folder', path: '/tmp/openvst-test/VST3' }, { label: 'System folder', path: '/Library/Audio/Plug-Ins/VST3' }],
    AU: [{ label: 'User folder', path: '/tmp/openvst-test/Components' }, { label: 'System folder', path: '/Library/Audio/Plug-Ins/Components' }],
    Standalone: [{ label: 'User folder', path: '/tmp/openvst-test/Applications' }, { label: 'System folder', path: '/Applications' }],
  },
  plugins: catalog.map(plugin => ({
    ...plugin,
    type: plugin.type as PluginType,
    url: `https://github.com/alanmarcero/${plugin.repo}`,
    screenshotUrl: TEST_SCREENSHOT,
    formats: Object.keys(plugin.bundleNames) as PluginFormat[],
    installed: plugin.id === 'openEDMFilter'
      ? [{ format: 'VST3', version: 'v0.9.0', path: '/tmp/openvst-test/existing.vst3', managed: true }]
      : [],
    releases: [{
      tag: 'v1.0.0', name: 'v1.0.0', publishedAt: '2026-10-20T12:00:00Z',
      notes: plugin.id === 'openEDMFilter'
        ? '# openEDMFilter 1.0.0\n\nAdds analog drive curves and LFO sync refinements.\n\n- Improved filter envelope tracking.\n\n![Preview](https://raw.githubusercontent.com/alanmarcero/openEDMFilter/v1.0.0/assets/native-ui.png)'
        : '',
      url: `https://github.com/alanmarcero/${plugin.repo}/releases/tag/v1.0.0`,
      assets: [{ name: `${plugin.repo}-macOS.zip`, url: 'https://example.invalid/test.zip', size: 1024, compatible: true }],
    }],
  })),
};

// Only the preload boundary is replaced. Tests exercise the built production UI.
const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(state => {
      const fixture: Window['__managerTest'] = { state, calls: [], failInstall: false };
      window.__managerTest = fixture;
      let logLines = ['2026-11-18T16:00:00Z openEDMFilter: complete'];
      const backupStore = {
        entries: [
          {
            name: 'openEDMFilter-v0.9.0',
            path: '/tmp/openvst-test/backups/openEDMFilter-v0.9.0',
            size: 8_400_000,
            modifiedAt: '2026-12-28T10:00:00Z',
            pluginId: 'openEDMFilter',
            pluginName: 'openEDMFilter',
            version: 'v0.9.0',
            canRestore: true,
          },
        ],
      };
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (text: string) => { (window as unknown as { __copied?: string }).__copied = text; } },
        configurable: true,
      });
      const snapshot = () => structuredClone(fixture.state);
      window.manager = {
        getState: async () => snapshot(), refresh: async () => snapshot(),
        onProgress: () => () => {},
        onMenuAction: callback => {
          (window as unknown as { __emitMenuAction?: (action: string) => void }).__emitMenuAction = callback;
          return () => { delete (window as unknown as { __emitMenuAction?: (action: string) => void }).__emitMenuAction; };
        },
        openExternal: async () => {},
        openFolder: async () => {},
        openDataFolder: async () => {},
        getActivityLog: async () => [...logLines],
        clearActivityLog: async () => { logLines = []; return []; },
        clearCache: async () => snapshot(),
        cancelOperation: async () => true,
        listBackups: async () => ({
          folder: fixture.state.settings.backupFolder,
          totalBytes: backupStore.entries.reduce((sum, item) => sum + item.size, 0),
          entries: [...backupStore.entries],
        }),
        deleteBackup: async name => {
          backupStore.entries = backupStore.entries.filter(item => item.name !== name);
          return {
            folder: fixture.state.settings.backupFolder,
            totalBytes: backupStore.entries.reduce((sum, item) => sum + item.size, 0),
            entries: [...backupStore.entries],
          };
        },
        restoreBackup: async name => {
          const entry = backupStore.entries.find(item => item.name === name)!;
          const plugin = fixture.state.plugins.find(item => item.id === entry.pluginId)!;
          plugin.installed = [{ format: 'VST3', version: entry.version ?? 'v0.9.0', path: '/tmp/openvst-test/existing.vst3', managed: true }];
          return snapshot();
        },
        syncDesktopShortcuts: async () => ({ synced: 27, removed: 0, state: snapshot() }),
        exportSetup: async () => ({ path: '/tmp/openvst-test/openvst-setup.json', installedCount: 1 }),
        importSetup: async () => ({
          state: snapshot(),
          totalInSetup: 2,
          missingIds: ['openFruit'],
        }),
        installAll: async options => {
          const filterType = options?.type;
          const filterIds = options?.ids && new Set(options.ids);
          fixture.state.plugins.forEach(plugin => {
            const pType = plugin.type ?? (plugin.category === 'Instrument' ? 'synth' : 'fx');
            if (filterIds && !filterIds.has(plugin.id)) return;
            if (filterType && pType !== filterType) return;
            if (plugin.installed.length > 0 && !options?.overwrite) return;
            fixture.calls.push({ kind: 'install', id: plugin.id, tag: plugin.releases[0]?.tag ?? 'v1.0.0', formats: ['VST3'] });
            plugin.installed = [{ format: 'VST3', version: plugin.releases[0]?.tag ?? 'v1.0.0', path: `/tmp/openvst-test/${plugin.id}.vst3`, managed: true }];
          });
          return snapshot();
        },
        launchStandalone: async id => {
          (window as unknown as { __launched?: string[] }).__launched = [
            ...((window as unknown as { __launched?: string[] }).__launched ?? []),
            id,
          ];
          return { launched: true, path: `/tmp/openvst-test/${id}` };
        },
        installLocalFile: async id => {
          const plugin = fixture.state.plugins.find(item => item.id === id)!;
          plugin.installed = [{ format: 'VST3', version: 'v1.0.0', path: `/tmp/openvst-test/${id}.vst3`, managed: true, size: 4_194_304 }];
          return snapshot();
        },
        setTheme: async theme => {
          (window as unknown as { __nativeTheme?: string }).__nativeTheme = theme;
          return true;
        },
        chooseDirectory: async () => '/tmp/openvst-test/chosen',
        saveSettings: async patch => {
          const cleanedGroupFormats: Partial<Record<PluginType, PluginFormat[]>> = {};
          const rawGroupFormats = patch.groupFormats !== undefined
            ? patch.groupFormats
            : (fixture.state.settings.groupFormats ?? {});
          Object.keys(rawGroupFormats).forEach(groupKey => {
            const key = groupKey as PluginType;
            const list = rawGroupFormats[key];
            if (Array.isArray(list) && list.length > 0) cleanedGroupFormats[key] = list;
          });
          const cleanedPluginFormats: Record<string, PluginFormat[]> = {};
          const rawPluginFormats = patch.pluginFormats !== undefined ? patch.pluginFormats : (fixture.state.settings.pluginFormats ?? {});
          Object.keys(rawPluginFormats).forEach(pluginId => {
            const list = rawPluginFormats[pluginId];
            if (Array.isArray(list) && list.length > 0) cleanedPluginFormats[pluginId] = list;
          });
          const cleanedGroupShortcuts: Partial<Record<PluginType, boolean>> = {};
          const rawGroupShortcuts = patch.groupDesktopShortcuts !== undefined
            ? patch.groupDesktopShortcuts
            : (fixture.state.settings.groupDesktopShortcuts ?? {});
          Object.keys(rawGroupShortcuts).forEach(groupKey => {
            const key = groupKey as PluginType;
            const value = rawGroupShortcuts[key];
            if (typeof value === 'boolean') cleanedGroupShortcuts[key] = value;
          });
          const cleanedShortcuts: Record<string, boolean> = {};
          const rawShortcuts = patch.pluginDesktopShortcuts !== undefined
            ? patch.pluginDesktopShortcuts
            : (fixture.state.settings.pluginDesktopShortcuts ?? {});
          Object.keys(rawShortcuts).forEach(pluginId => {
            const value = rawShortcuts[pluginId];
            if (typeof value === 'boolean') cleanedShortcuts[pluginId] = value;
          });
          fixture.state.settings = {
            ...fixture.state.settings,
            ...patch,
            paths: { ...fixture.state.settings.paths, ...patch.paths },
            groupFormats: cleanedGroupFormats,
            pluginFormats: cleanedPluginFormats,
            groupDesktopShortcuts: cleanedGroupShortcuts,
            pluginDesktopShortcuts: cleanedShortcuts,
          };
          return snapshot();
        },
        install: async request => {
          fixture.calls.push({ kind: 'install', ...request });
          if (fixture.failInstall) throw new Error('Download interrupted. Try again.');
          const plugin = fixture.state.plugins.find(item => item.id === request.id)!;
          plugin.installed = plugin.installed.filter(item => !request.formats.includes(item.format));
          plugin.installed.push(...request.formats.map(format => ({ format, version: request.tag, path: '/tmp/openvst-test/plugin', managed: true })));
          return snapshot();
        },
        uninstall: async request => {
          fixture.calls.push({ kind: 'uninstall', ...request });
          const plugin = fixture.state.plugins.find(item => item.id === request.id)!;
          plugin.installed = plugin.installed.filter(item => !request.formats.includes(item.format));
          return snapshot();
        },
      };
    }, initialState);
    await page.goto('/');
    await expect(page.locator('.plugin-row')).toHaveCount(catalog.length);
    await use(page);
  },
});

async function expectSeparatedControls(page: Page) {
  const layout = await page.evaluate(() => {
    const scope = document.querySelector('dialog[open]') ?? document;
    const ancestorsOf = (node: Element | null): Element[] =>
      !node || node === document.documentElement ? [] : [node, ...ancestorsOf(node.parentElement)];
    const clippedRect = (element: Element) => {
      const raw = element.getBoundingClientRect();
      const bounds = ancestorsOf(element.parentElement).reduce((box, parent) => {
        const style = getComputedStyle(parent);
        if (!/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) return box;
        const clip = parent.getBoundingClientRect();
        return {
          left: Math.max(box.left, clip.left),
          top: Math.max(box.top, clip.top),
          right: Math.min(box.right, clip.right),
          bottom: Math.min(box.bottom, clip.bottom),
        };
      }, { left: raw.left, top: raw.top, right: raw.right, bottom: raw.bottom });
      return { ...bounds, width: Math.max(0, bounds.right - bounds.left), height: Math.max(0, bounds.bottom - bounds.top) };
    };
    const controls = [...scope.querySelectorAll('button,input,select')].map(element => ({
      name: element.getAttribute('aria-label') || element.textContent?.trim() || element.tagName,
      rect: clippedRect(element), visible: getComputedStyle(element).visibility !== 'hidden',
    })).filter(control => control.visible && control.rect.width > 0 && control.rect.height > 0);
    const overlaps: string[] = [];
    for (let a = 0; a < controls.length; a++) {
      for (let b = a + 1; b < controls.length; b++) {
        const first = controls[a], second = controls[b];
        const width = Math.min(first.rect.right, second.rect.right) - Math.max(first.rect.left, second.rect.left);
        const height = Math.min(first.rect.bottom, second.rect.bottom) - Math.max(first.rect.top, second.rect.top);
        if (width > 1 && height > 1) overlaps.push(`${first.name} overlaps ${second.name}`);
      }
    }
    const detailOverflow = ['.plugin-detail', '.plugin-detail-body', '.plugin-update-notes']
      .flatMap(selector => [...scope.querySelectorAll(selector)])
      .filter(element => element.scrollWidth > element.clientWidth + 1)
      .map(element => `${element.className} (${element.scrollWidth}>${element.clientWidth})`);
    return { overlaps, horizontalOverflow: document.documentElement.scrollWidth > innerWidth, detailOverflow };
  });
  expect(layout).toEqual({ overlaps: [], horizontalOverflow: false, detailOverflow: [] });
}

for (const theme of ['Light', 'Dark', 'Cyberpunk']) {
  for (const viewport of [{ width: 1220, height: 820 }, { width: 860, height: 620 }]) {
    test(`${theme} persists and controls stay separate at ${viewport.width}×${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.getByRole('button', { name: theme, exact: true }).click();
      await page.reload();
      await expect(page.getByRole('button', { name: theme, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
      await expectSeparatedControls(page);

      await page.getByRole('button', { name: /openEDMFilter Filter/ }).click();
      await page.getByRole('button', { name: 'Update plugin', exact: true }).scrollIntoViewIfNeeded();
      await expectSeparatedControls(page);
      await page.getByRole('button', { name: 'Remove openEDMFilter', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectSeparatedControls(page);
      await page.getByRole('button', { name: 'Keep plugin', exact: true }).click();

      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await expect(page.getByRole('button', { name: theme, exact: true })).toBeVisible();
      await expectSeparatedControls(page);
      await page.getByRole('switch', { name: 'Include prereleases' }).click();
      await page.getByRole('button', { name: 'Save changes', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
    });
  }
}

test('can select installation folder from options and save', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const select = page.getByRole('combobox', { name: 'VST3 location' });
  await expect(select).toBeVisible();
  await select.selectOption('/Library/Audio/Plug-Ins/VST3');
  await expect(page.locator('#path-VST3')).toHaveValue('/Library/Audio/Plug-Ins/VST3');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  const savedState = await page.evaluate(() => window.__managerTest.state);
  expect(savedState.settings.paths.VST3).toBe('/Library/Audio/Plug-Ins/VST3');
});

test('successful install and confirmed removal still complete with stale metadata', async ({ page }) => {
  await page.getByRole('button', { name: /openGlitchFX Creative/ }).click();
  await page.evaluate(() => {
    window.__managerTest.state.error = 'Using saved catalog metadata.';
    window.__managerTest.state.offline = true;
  });
  await page.getByRole('button', { name: 'Install plugin', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Installed', exact: true })).toBeDisabled();
  await expect(page.getByText('Using saved catalog metadata.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove openGlitchFX', exact: true }).click();
  await page.getByRole('button', { name: 'Keep plugin', exact: true }).click();
  expect(await page.evaluate(() => window.__managerTest.calls.filter(call => call.kind === 'uninstall'))).toEqual([]);
  await page.getByRole('button', { name: 'Remove openGlitchFX', exact: true }).click();
  await page.getByRole('button', { name: 'Remove plugin', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Install plugin', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Remove openGlitchFX', exact: true })).toHaveCount(0);
});

test('a failed installation remains uninstalled and can be retried', async ({ page }) => {
  await page.getByRole('button', { name: /openGlitchFX Creative/ }).click();
  await page.evaluate(() => { window.__managerTest.failInstall = true; });
  await page.getByRole('button', { name: 'Install plugin', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Download interrupted. Try again.');
  await expect(page.getByRole('button', { name: 'Remove openGlitchFX', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Install plugin', exact: true })).toBeEnabled();
  await page.evaluate(() => { window.__managerTest.failInstall = false; });
  await page.getByRole('button', { name: 'Install plugin', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Installed', exact: true })).toBeDisabled();
});

test('update all promotes prereleases to stable without downgrading a newer format', async ({ page }) => {
  await page.evaluate(() => {
    const plugins = window.__managerTest.state.plugins;
    const glitch = plugins.find(plugin => plugin.id === 'openGlitchFX')!;
    glitch.installed = [{ format: 'VST3', version: 'v2.0.0-beta', path: '/tmp/glitch.vst3', managed: true }];
    glitch.releases[0].tag = 'v2.0.0';
    const filter = plugins.find(plugin => plugin.id === 'openEDMFilter')!;
    filter.installed = [
      { format: 'VST3', version: 'v1.0.0', path: '/tmp/filter.vst3', managed: true },
      { format: 'AU', version: 'v2.0.0-beta', path: '/tmp/filter.component', managed: true },
    ];
    filter.releases[0].tag = 'v1.1.0';
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await page.getByRole('button', { name: 'Updates', exact: true }).click();
  await expect(page.locator('.plugin-row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Update all', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'You’re up to date' })).toBeVisible();
  expect(await page.evaluate(() => window.__managerTest.calls)).toEqual([
    { kind: 'install', id: 'openGlitchFX', tag: 'v2.0.0', formats: ['VST3'] },
    { kind: 'install', id: 'openEDMFilter', tag: 'v1.1.0', formats: ['VST3'] },
  ]);
  expect(await page.evaluate(() => window.__managerTest.state.plugins.find(plugin => plugin.id === 'openEDMFilter')!.installed.find(item => item.format === 'AU')!.version)).toBe('v2.0.0-beta');
});

test('can uninstall all installed plugins with confirmation', async ({ page }) => {
  await page.getByRole('button', { name: 'Installed plugins', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Uninstall all', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Uninstall all', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('This removes all 1 installed plugin from your computer.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Uninstall all', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Your collection starts here' })).toBeVisible();
  expect(await page.evaluate(() => window.__managerTest.calls.filter(c => c.kind === 'uninstall'))).toEqual([
    { kind: 'uninstall', id: 'openEDMFilter', formats: ['VST3'], unmanaged: true },
  ]);
});

test('can install all uninstalled plugins with one button press', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Install all', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Install all', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Install all', exact: true })).toHaveCount(0);
  const installCalls = await page.evaluate(() => window.__managerTest.calls.filter(c => c.kind === 'install'));
  expect(installCalls.length).toBe(catalog.length - 1);
});

test('shows latest release notes when updates exist, renders auto-updating screenshots with lightbox, and gives every plugin a distinct icon', async ({ page }) => {
  const glyphMarkups = await page.locator('.plugin-row .plugin-glyph svg').evaluateAll(svgs => svgs.map(s => s.innerHTML));
  expect(glyphMarkups.length).toBe(catalog.length);
  expect(new Set(glyphMarkups).size).toBe(catalog.length);

  await page.getByRole('button', { name: /openEDMFilter Filter/ }).click();
  const notesPanel = page.getByRole('region', { name: 'Release notes for version 1.0.0' });
  await expect(notesPanel).toBeVisible();
  await expect(notesPanel).toContainText('Adds analog drive curves and LFO sync refinements.');
  await expect(notesPanel).toContainText('Improved filter envelope tracking.');

  const shotButton = page.getByRole('button', { name: 'Enlarge openEDMFilter screenshot' });
  await expect(shotButton).toBeVisible();
  await expect(shotButton.locator('img')).toHaveAttribute('src', TEST_SCREENSHOT);
  await shotButton.click();
  const modal = page.getByRole('dialog', { name: 'openEDMFilter' });
  await expect(modal).toBeVisible();
  await expectSeparatedControls(page);
  await modal.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(modal).toHaveCount(0);

  await page.getByRole('button', { name: 'Updates', exact: true }).click();
  await expect(page.locator('.plugin-row .plugin-version')).toContainText('0.9.0 → 1.0.0');
  await expect(page.locator('.plugin-row .plugin-update-summary')).toContainText('Adds analog drive curves and LFO sync refinements.');
  const toggle = page.getByRole('button', { name: 'Show full notes' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('region', { name: /Full release notes for openEDMFilter/ })).toHaveCount(0);
  await toggle.click();
  const fullNotes = page.getByRole('region', { name: /Full release notes for openEDMFilter/ });
  await expect(fullNotes).toContainText('Improved filter envelope tracking.');
  await expectSeparatedControls(page);
  await page.getByRole('button', { name: 'Collapse all notes', exact: true }).click();
  await expect(fullNotes).toHaveCount(0);
  await page.getByRole('button', { name: 'Expand all notes', exact: true }).click();
  await expect(fullNotes).toContainText('Improved filter envelope tracking.');
  await page.getByRole('button', { name: 'Hide full notes' }).click();
  await expect(fullNotes).toHaveCount(0);
  await expectSeparatedControls(page);

  await page.getByRole('button', { name: 'Installed plugins', exact: true }).click();
  await expect(page.locator('.plugin-row .plugin-update-summary')).toContainText('Adds analog drive curves and LFO sync refinements.');
  await page.getByRole('button', { name: 'Expand all notes', exact: true }).click();
  const installedNotes = page.getByRole('region', { name: /Full release notes for openEDMFilter/ });
  await expect(installedNotes).toContainText('Improved filter envelope tracking.');
  await expectSeparatedControls(page);
  await page.getByRole('button', { name: 'Collapse all notes', exact: true }).click();
  await expect(installedNotes).toHaveCount(0);
});

test('supports grouping by plugin type, Installed/Not Installed subsections, CPU sorting, alias search, keyboard focus, detail release notes, formatted update modal, and path validation', async ({ page }) => {
  await expect(page.getByRole('region', { name: 'Drum plugins' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Synth plugins' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'FX plugins' })).toBeVisible();
  await expect(page.locator('[data-subgroup="fx-installed"] .plugin-row .plugin-name')).toHaveText(['openEDMFilter']);
  await expect(page.locator('[data-subgroup="fx-not-installed"] .plugin-row')).toHaveCount(9);

  const sortSelect = page.getByRole('combobox', { name: 'Sort' });
  await sortSelect.selectOption('name');
  const synthNames = await page.locator('[data-subgroup="synth-not-installed"] .plugin-row .plugin-name').allTextContents();
  expect(synthNames).toEqual([...synthNames].sort((a, b) => a.localeCompare(b)));

  await sortSelect.selectOption('cpu-desc');
  const topSynth = await page.locator('[data-subgroup="synth-not-installed"] .plugin-row').first().innerText();
  expect(topSynth).toContain('CPU 10/10');

  const typeSelect = page.getByRole('combobox', { name: 'Plugin type' });
  await typeSelect.selectOption('drum');
  await expect(page.locator('.plugin-row')).toHaveCount(5);
  await typeSelect.selectOption('all');
  await sortSelect.selectOption('name');

  await page.keyboard.press('/');
  const search = page.getByRole('textbox', { name: 'Search plugins' });
  await expect(search).toBeFocused();
  await search.fill('openMaster');
  await expect(page.locator('.plugin-row')).toHaveCount(1);
  await expect(page.locator('.plugin-row .plugin-name')).toHaveText('openBassSpace');
  await search.press('Escape');
  await expect(search).toHaveValue('');

  await page.evaluate(() => {
    const bass = window.__managerTest.state.plugins.find(p => p.id === 'openBassSpace')!;
    bass.releases[0].prerelease = true;
    bass.releases[0].notes = '### Changes\n\n---\n\n> Important note\n\n1. Added *stereo* width mode in https://github.com/alanmarcero/openBassSpace/pull/12. See [guide](https://example.com).\n2. Tightened low-end mono.';
    window.__managerTest.state.error = 'GitHub rate limit reached. Add a GitHub Token in Settings.';
    window.__managerTest.state.offline = false;
    window.__managerTest.state.appUpdate = {
      available: true,
      currentVersion: '1.3.1',
      latestVersion: '1.4.0',
      notes: '## Highlights\n\n- **Faster** refresh with [details](https://example.com).',
      url: 'https://github.com/alanmarcero/alan-m-OpenVSTManager/releases/tag/v1.4.0',
    };
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'GitHub rate limit reached.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Settings', exact: true })).toBeVisible();
  await expect(page.locator('.last-checked')).not.toContainText('Offline');
  await expect(page.getByRole('combobox', { name: 'Category' })).toContainText(/Mastering \(\d+\)/);

  await page.getByRole('button', { name: /openEDMFilter Filter/ }).click();
  await page.getByRole('button', { name: 'Copy openEDMFilter VST3 path' }).click();
  await expect(page.getByText('Copied path to clipboard.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied?: string }).__copied)).toBe('/tmp/openvst-test/existing.vst3');
  await expectSeparatedControls(page);

  await page.getByRole('button', { name: /openBassSpace Mastering/ }).click();
  await expect(page.locator('.version-label')).toContainText('Pre-release ·');
  await expect(page.locator('#release-openBassSpace')).toContainText('(pre-release)');
  const detailNotes = page.getByRole('region', { name: 'Release notes for version 1.0.0' });
  await expect(detailNotes).toBeVisible();
  await expect(detailNotes.locator('ol li')).toHaveCount(2);
  await expect(detailNotes).toContainText('Important note');
  await expect(detailNotes).toContainText('(#12)');
  await expect(detailNotes).toContainText('Added stereo width mode');
  await expect(detailNotes).not.toContainText('---');
  await expect(detailNotes).not.toContainText('https://example.com');

  await expect(page.locator('.plugin-detail .format-fieldset')).toHaveCount(0);
  const bassCard = page.locator('.plugin-row[data-plugin-id="openBassSpace"]');
  await bassCard.getByLabel('openBassSpace AU').click();
  await bassCard.getByLabel('openBassSpace VST3').click();
  await expect(bassCard.getByLabel('openBassSpace VST3')).toBeChecked();
  await bassCard.getByRole('button', { name: 'Use global settings for openBassSpace' }).click();

  await page.getByRole('button', { name: 'Update to v1.4.0' }).click();
  const updateDialog = page.getByRole('dialog', { name: 'Update OpenVST Manager' });
  await expect(updateDialog).toBeVisible();
  await expect(updateDialog).toContainText('Faster refresh with details.');
  await expect(updateDialog).not.toContainText('https://example.com');
  await expectSeparatedControls(page);
  await page.keyboard.press('Escape');
  await expect(updateDialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('#path-VST3').fill('relative/path');
  await expect(page.getByText('Enter an absolute folder path.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.locator('#path-VST3')).toHaveValue('/tmp/openvst-test/VST3');
  await page.getByRole('button', { name: 'Show recent activity' }).click();
  await expect(page.getByText(/openEDMFilter: complete/)).toBeVisible();
  await expectSeparatedControls(page);
  await page.getByRole('button', { name: 'Clear log' }).click();
  await expect(page.getByText('No activity recorded yet.')).toBeVisible();
  await expectSeparatedControls(page);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    const bass = window.__managerTest.state.plugins.find(p => p.id === 'openBassSpace')!;
    bass.error = 'GitHub rate limit reached. Try again later.';
    const filter = window.__managerTest.state.plugins.find(p => p.id === 'openEDMFilter')!;
    filter.installed = [{ format: 'VST3', version: 'v1.0.0', path: '/tmp/openvst-test/existing.vst3', managed: true }];
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await expect(page.getByRole('button', { name: /openBassSpace Mastering/ })).not.toContainText('Release unavailable');

  const searchBox = page.getByRole('textbox', { name: 'Search plugins' });
  await searchBox.fill('openMaster');
  await expect(page.locator('.result-count')).toHaveText(`1 of ${catalog.length} plugins`);
  await searchBox.press('Escape');

  await page.getByRole('button', { name: 'Installed plugins', exact: true }).click();
  await expect(page.locator('.plugin-row .plugin-update-summary')).toContainText('Adds analog drive curves and LFO sync refinements.');
  await page.getByRole('button', { name: 'Show full notes' }).click();
  await expect(page.getByRole('region', { name: /Full release notes for openEDMFilter 1\.0\.0/ })).toContainText('Improved filter envelope tracking.');
});

const notesByPlugin = todayNotes as Record<string, { tag: string; excerpt: string; notes: string }>;

test('shows today’s release notes for every plugin, installed notes beside the latest, and a bundled screenshot when the live image fails', async ({ page }) => {
  await page.evaluate(notes => {
    for (const plugin of window.__managerTest.state.plugins) {
      const entry = notes[plugin.id];
      if (!entry) {
        plugin.releases[0].notes = '';
        continue;
      }
      plugin.releases[0].tag = entry.tag;
      plugin.releases[0].name = entry.tag;
      plugin.releases[0].notes = entry.notes;
    }
    const filter = window.__managerTest.state.plugins.find(item => item.id === 'openEDMFilter')!;
    const latest = filter.releases[0];
    filter.releases = [
      latest,
      { ...latest, tag: 'v1.12.0', name: 'v1.12.0', notes: 'Older filter release kept its envelope notes.' },
    ];
    filter.installed = [{ format: 'VST3', version: 'v1.12.0', path: '/tmp/filter.vst3', managed: true }];
    const sausage = window.__managerTest.state.plugins.find(item => item.id === 'openSausage')!;
    sausage.releases[0].notes += '\n\n<script>alert(1)</script> <img src=x onerror=alert(1)> **safe bold**';
  }, notesByPlugin);
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();

  for (const plugin of catalog) {
    await page.getByRole('button', { name: new RegExp(`^${plugin.name}\\s+${plugin.category}`) }).click();
    const entry = notesByPlugin[plugin.id];
    if (!entry) {
      await expect(page.getByRole('region', { name: /Release notes for version/ })).toContainText('No release notes for this version.');
      continue;
    }
    const version = entry.tag.replace(/^v/, '');
    await expect(page.getByRole('region', { name: `Release notes for version ${version}` })).toContainText(entry.excerpt);
  }

  await page.getByRole('button', { name: /^openEDMFilter\s+Filter/ }).click();
  await expect(page.getByRole('region', { name: 'Installed release notes for version 1.12.0' })).toContainText('Older filter release kept its envelope notes.');
  await expect(page.getByRole('region', { name: 'Release notes for version 1.13.0' })).toContainText('envelope can follow the sidechain');

  await page.getByRole('button', { name: /^openSausage\s+Creative/ }).click();
  const sausageNotes = page.getByRole('region', { name: 'Release notes for version 1.10.1' });
  await expect(sausageNotes).toContainText('<script>alert(1)</script>');
  await expect(sausageNotes.locator('script, img')).toHaveCount(0);
  await expect(sausageNotes.locator('strong')).toHaveText('safe bold');
  await page.evaluate(() => {
    window.__managerTest.state.error = 'GitHub rate limit reached. Try again after 1:00 AM.';
    window.__managerTest.state.offline = false;
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'GitHub rate limit reached.' })).toBeVisible();
  await expect(sausageNotes).toContainText('48 factory recipes');

  await page.evaluate(() => {
    const plugin = window.__managerTest.state.plugins.find(item => item.id === 'openDucker')!;
    plugin.screenshotUrl = './bundled-screenshots/missing-live.png';
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await page.getByRole('button', { name: /^openDucker\s+Dynamics/ }).click();
  const preview = page.getByRole('button', { name: 'Enlarge openDucker screenshot' }).locator('img');
  await expect(preview).toHaveAttribute('src', './bundled-screenshots/openDucker.png');
  await expect(preview).toBeVisible();
});

test('manage all plugins adopts unmanaged supported plugins where a release is available', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Manage all plugins', exact: true })).toHaveCount(0);

  await page.evaluate(() => {
    const plugins = window.__managerTest.state.plugins;
    const valkyrie = plugins.find(item => item.id === 'openValkyrie')!;
    valkyrie.installed = [{ format: 'VST3', version: '1.0.0', path: '/tmp/openvst-test/openValkyrie.vst3', managed: false }];
    const zeta = plugins.find(item => item.id === 'openZeta')!;
    zeta.installed = [{ format: 'VST3', version: null, path: '/tmp/openvst-test/openZeta.vst3', managed: false }];
    const nl1 = plugins.find(item => item.id === 'OpenAM-NL1')!;
    nl1.installed = [{ format: 'VST3', version: null, path: '/tmp/openvst-test/OpenAM-NL1.vst3', managed: false }];
    nl1.releases = [];
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();

  const manageAllButton = page.getByRole('button', { name: 'Manage all plugins', exact: true });
  await expect(manageAllButton).toBeVisible();
  await expect(manageAllButton).toHaveAttribute('title', 'Manage 2 unmanaged plugins');

  await page.setViewportSize({ width: 860, height: 620 });
  await expectSeparatedControls(page);
  await page.setViewportSize({ width: 1220, height: 820 });
  await expectSeparatedControls(page);

  await page.getByRole('button', { name: 'Installed plugins', exact: true }).click();
  await expect(manageAllButton).toBeVisible();
  await expectSeparatedControls(page);

  await manageAllButton.click();
  await expect(page.getByText('All unmanaged plugins are now managed.')).toBeVisible();
  await expect(manageAllButton).toHaveCount(0);

  const calls = await page.evaluate(() => window.__managerTest.calls.filter(call => call.kind === 'install'));
  expect(calls).toEqual([
    { kind: 'install', id: 'openValkyrie', tag: 'v1.0.0', formats: ['VST3'], overwrite: true },
    { kind: 'install', id: 'openZeta', tag: 'v1.0.0', formats: ['VST3'], overwrite: true },
  ]);

  const nl1Managed = await page.evaluate(() =>
    window.__managerTest.state.plugins.find(item => item.id === 'OpenAM-NL1')!.installed[0].managed
  );
  expect(nl1Managed).toBe(false);
});

test('keeps the right-side plugin description visible while scrolling through the plugin list', async ({ page }) => {
  const expectDescriptionInViewport = async () => {
    const metrics = await page.evaluate(() => {
      const heading = document.querySelector('.plugin-detail h2')!.getBoundingClientRect();
      const description = document.querySelector('.plugin-detail .plugin-description')!.getBoundingClientRect();
      return {
        viewportHeight: window.innerHeight,
        headingTop: heading.top,
        descriptionTop: description.top,
        descriptionBottom: description.bottom,
      };
    });
    expect(metrics.headingTop).toBeGreaterThanOrEqual(0);
    expect(metrics.descriptionTop).toBeGreaterThanOrEqual(0);
    expect(metrics.descriptionBottom).toBeLessThanOrEqual(metrics.viewportHeight);
  };

  await page.setViewportSize({ width: 1220, height: 820 });
  await expectDescriptionInViewport();
  await page.evaluate(() => window.scrollTo(0, 1400));
  await expectDescriptionInViewport();
  await page.getByRole('button', { name: /^OpenAM-CZ1\s+Instrument/ }).scrollIntoViewIfNeeded();
  await expectDescriptionInViewport();
  await page.getByRole('button', { name: /^OpenAM-CZ1\s+Instrument/ }).click();
  await expect(page.locator('.plugin-detail h2')).toHaveText('OpenAM-CZ1');
  await page.evaluate(() => window.scrollTo(0, 1400));
  await expectDescriptionInViewport();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expectDescriptionInViewport();

  await page.setViewportSize({ width: 860, height: 620 });
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expectDescriptionInViewport();
  await expectSeparatedControls(page);
});

test('allows selecting VST3, AU, and Standalone globally on the main list and overriding or removing formats per plugin card', async ({ page }) => {
  const globalBar = page.getByRole('region', { name: 'Global install formats' });
  await expect(globalBar).toBeVisible();
  await globalBar.getByLabel('Global App (.app)').click();

  const savedGlobal = await page.evaluate(() => window.__managerTest.state.settings.preferredFormats);
  expect(savedGlobal).toEqual(['VST3', 'AU', 'Standalone']);

  // Customize openWallLimiter directly on its main card to VST3 only (no App or AU)
  const wallCard = page.locator('.plugin-row[data-plugin-id="openWallLimiter"]');
  await wallCard.scrollIntoViewIfNeeded();
  await expect(wallCard.locator('.plugin-row-format-scope')).toContainText('Global');
  await expect(wallCard.getByLabel('openWallLimiter App (.app)')).toBeChecked();

  await wallCard.getByLabel('openWallLimiter App (.app)').click();
  await wallCard.getByLabel('openWallLimiter AU').click();
  await expect(wallCard.locator('.plugin-row-format-scope')).toContainText('Custom');
  await expect(wallCard.getByRole('button', { name: 'Use global settings for openWallLimiter' })).toBeVisible();
  await expect(page.locator('.plugin-detail .format-fieldset')).toHaveCount(0);

  // OpenAM-R2 follows global (VST3 + AU + Standalone) and installs all three
  const r2Card = page.locator('.plugin-row[data-plugin-id="OpenAM-R2"]');
  await r2Card.scrollIntoViewIfNeeded();
  await expect(r2Card.locator('.plugin-row-format-scope')).toContainText('Global');
  await expect(r2Card.getByLabel('OpenAM-R2 App (.app)')).toBeChecked();
  await r2Card.getByRole('button', { name: /^OpenAM-R2\s+Instrument/ }).click();
  const detail = page.locator('.plugin-detail');
  await detail.getByRole('button', { name: 'Install plugin', exact: true }).click();
  await expect(detail.getByRole('button', { name: 'Installed', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expectSeparatedControls(page);

  // Per-format removal on OpenAM-R2 removes Standalone while keeping VST3 and AU
  await detail.getByRole('button', { name: 'Remove OpenAM-R2 Standalone', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove plugin', exact: true }).click();
  const r2Formats = await page.evaluate(() =>
    window.__managerTest.state.plugins.find(p => p.id === 'OpenAM-R2')!.installed.map(i => i.format)
  );
  expect(r2Formats).toEqual(['VST3', 'AU']);

  // Verify openWallLimiter retained its per-plugin Custom override and can reset to Global
  await wallCard.scrollIntoViewIfNeeded();
  await expect(wallCard.locator('.plugin-row-format-scope')).toContainText('Custom');
  await expect(wallCard.getByLabel('openWallLimiter App (.app)')).not.toBeChecked();
  await wallCard.getByRole('button', { name: 'Use global settings for openWallLimiter' }).click();
  await expect(wallCard.locator('.plugin-row-format-scope')).toContainText('Global');
  await expect(wallCard.getByLabel('openWallLimiter App (.app)')).toBeChecked();

  // Settings stays in sync with standalone path and global format selections
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const standaloneSelect = page.getByRole('combobox', { name: 'Standalone location' });
  await expect(standaloneSelect).toBeVisible();
  await standaloneSelect.selectOption('/Applications');
  await expect(page.locator('#path-Standalone')).toHaveValue('/Applications');
  await expect(page.locator('.settings-section').filter({ hasText: 'Install formats' }).getByLabel('App (.app)', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await expectSeparatedControls(page);
});

test('supports Windows Desktop shortcuts globally and per plugin, removes detail horizontal scroll, and dark-themes Cyberpunk dropdowns', async ({ page }) => {
  await page.evaluate(() => {
    window.__managerTest.state.platform = 'win32';
    window.__managerTest.state.arch = 'x64';
    window.__managerTest.state.settings.preferredFormats = ['VST3'];
    window.__managerTest.state.settings.paths = {
      VST3: 'C:\\Program Files\\Common Files\\VST3',
      Standalone: 'C:\\Users\\Test\\AppData\\Local\\Programs\\OpenVST Standalone',
    };
    window.__managerTest.state.plugins.forEach(plugin => {
      plugin.formats = ['VST3', 'Standalone'];
    });
    const kicker = window.__managerTest.state.plugins.find(plugin => plugin.id === 'openKicker')!;
    kicker.installed = [
      { format: 'VST3', version: 'v1.0.0', path: 'C:\\Program Files\\Common Files\\VST3\\openKicker.vst3', managed: true, size: 8314034 },
      { format: 'Standalone', version: 'v1.0.0', path: 'C:\\Users\\Test\\AppData\\Local\\Programs\\OpenVST Standalone\\openKicker.exe', managed: true, size: 8049152 },
    ];
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();

  const globalBar = page.getByRole('region', { name: 'Global install formats' });
  const globalShortcut = globalBar.getByLabel('Global desktop shortcuts');
  await expect(globalShortcut).toBeDisabled();

  await globalBar.getByLabel('Global Standalone (.exe)').click();
  await expect(globalShortcut).toBeEnabled();
  await globalShortcut.click();
  expect(await page.evaluate(() => window.__managerTest.state.settings.createDesktopShortcuts)).toBe(true);

  const kickerCard = page.locator('.plugin-row[data-plugin-id="openKicker"]');
  const kickerShortcut = kickerCard.getByLabel('openKicker desktop shortcut');
  await expect(kickerShortcut).toBeChecked();
  await kickerShortcut.click();
  await expect(kickerShortcut).not.toBeChecked();
  await expect(kickerCard.locator('.plugin-row-format-scope')).toContainText('Custom');
  expect(await page.evaluate(() => window.__managerTest.state.settings.pluginDesktopShortcuts)).toEqual({ openKicker: false });

  await kickerCard.getByRole('button', { name: /^openKicker\s+Instrument/ }).click();
  await page.getByRole('button', { name: 'Cyberpunk', exact: true }).click();

  // Check zero horizontal overflow in detail card with 2 installed formats across desktop viewports
  await page.setViewportSize({ width: 1220, height: 820 });
  await expectSeparatedControls(page);
  await page.setViewportSize({ width: 860, height: 620 });
  await expectSeparatedControls(page);

  // Verify Cyberpunk dropdown options have an explicit dark background (never white or transparent)
  const optionColors = await page.evaluate(() => {
    const selects = [...document.querySelectorAll('.category-select select, .release-select select')];
    return selects.map(select => {
      const option = select.querySelector('option:not(:checked)') ?? select.querySelector('option');
      const selectStyle = getComputedStyle(select);
      const optionStyle = option ? getComputedStyle(option) : null;
      return {
        colorScheme: selectStyle.colorScheme,
        optionBg: optionStyle?.backgroundColor ?? '',
      };
    });
  });
  expect(optionColors.length).toBeGreaterThanOrEqual(4);
  expect(optionColors.every(item => item.colorScheme.includes('dark'))).toBe(true);
  expect(optionColors.every(item => ['rgb(18, 29, 49)', 'rgb(44, 40, 80)'].includes(item.optionBg))).toBe(true);
});

test('supports per-group Desktop shortcuts (Synth-only), group install, Standalone launch, multi-word search, post-update What’s New dialog, and backup browser', async ({ page }) => {
  await page.evaluate(() => {
    window.__managerTest.state.platform = 'win32';
    window.__managerTest.state.arch = 'x64';
    window.__managerTest.state.settings.preferredFormats = ['VST3'];
    window.__managerTest.state.plugins.forEach(plugin => {
      plugin.formats = ['VST3', 'Standalone'];
    });
    const r2 = window.__managerTest.state.plugins.find(plugin => plugin.id === 'OpenAM-R2')!;
    r2.installed = [
      { format: 'VST3', version: 'v1.0.0', path: 'C:\\VST3\\OpenAM-R2.vst3', managed: true },
      { format: 'Standalone', version: 'v1.0.0', path: 'C:\\Standalone\\OpenAM-R2.exe', managed: true },
    ];
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();

  // Toggle Synth-only desktop shortcuts directly from the Synth group header
  const synthGroup = page.getByRole('region', { name: 'Synth plugins' });
  const synthShortcut = synthGroup.getByLabel('Synth desktop shortcuts');
  const drumShortcut = page.getByRole('region', { name: 'Drum plugins' }).getByLabel('Drum desktop shortcuts');
  await expect(synthShortcut).not.toBeChecked();
  await expect(drumShortcut).not.toBeChecked();

  await synthShortcut.click();
  await expect(synthShortcut).toBeChecked();
  await expect(drumShortcut).not.toBeChecked();
  expect(await page.evaluate(() => window.__managerTest.state.settings.groupDesktopShortcuts)).toEqual({ synth: true });

  // Toggle Synth-only Standalone (.exe) without enabling Standalone on Drum or FX
  const synthStandalone = synthGroup.getByLabel('Synth Standalone (.exe)');
  await expect(synthStandalone).not.toBeChecked();
  await synthStandalone.click();
  await expect(synthStandalone).toBeChecked();
  expect(await page.evaluate(() => window.__managerTest.state.settings.groupFormats)).toEqual({ synth: ['VST3', 'Standalone'] });

  // Collapsing Drum group hides Drum rows cleanly while keeping header visible; re-expanding restores them
  await page.getByRole('button', { name: 'Toggle Drum plugins' }).click();
  await expect(page.locator('[data-subgroup="drum-not-installed"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Toggle Drum plugins' }).click();
  await expect(page.locator('[data-subgroup="drum-not-installed"]')).toHaveCount(1);

  // OpenAM-R2 inherits Group scope and has Launch button both on the row and in PluginDetail
  const r2Card = page.locator('.plugin-row[data-plugin-id="OpenAM-R2"]');
  await expect(r2Card.locator('.plugin-row-format-scope')).toContainText('Group');
  await expect(r2Card.getByLabel('OpenAM-R2 desktop shortcut')).toBeChecked();
  await r2Card.getByRole('button', { name: 'Launch OpenAM-R2 standalone', exact: true }).click();
  await r2Card.getByRole('button', { name: /^OpenAM-R2\s+Instrument/ }).click();
  await page.getByRole('button', { name: 'Launch OpenAM-R2', exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __launched?: string[] }).__launched)).toEqual(['OpenAM-R2', 'OpenAM-R2']);

  // Install from local archive works cleanly from PluginDetail
  await page.getByRole('button', { name: 'Install from local archive…' }).click();
  await expect(page.getByText('OpenAM-R2 installed from local archive.')).toBeVisible();

  // Disabling one Synth shortcut makes Synth group checkbox indeterminate; clicking it restores all Synths
  await r2Card.getByLabel('OpenAM-R2 desktop shortcut').click();
  await expect(synthShortcut).toHaveJSProperty('indeterminate', true);
  await synthShortcut.click();
  await expect(synthShortcut).toBeChecked();
  await expect(synthShortcut).toHaveJSProperty('indeterminate', false);

  // Per-group bulk Install installs only Drum plugins (5 total)
  await page.getByRole('button', { name: 'Install Drum plugins', exact: true }).click();
  const drumCalls = await page.evaluate(() => window.__managerTest.calls.filter(c => c.kind === 'install').map(c => c.id));
  expect(drumCalls).toHaveLength(5);

  // Multi-word smart search matches non-adjacent tokens and ROM-required / size sorting work cleanly
  const search = page.getByRole('textbox', { name: 'Search plugins' });
  await search.fill('virus firmware');
  await expect(page.locator('.plugin-row')).toHaveCount(2);
  await search.fill('rom required');
  await expect(page.locator('.plugin-row .rom-badge')).toHaveCount(11);
  await page.locator('.plugin-row .plugin-row-select').first().click();
  await expect(page.getByRole('button', { name: 'ROM setup guide' })).toBeVisible();
  await search.press('Escape');

  await page.getByRole('combobox', { name: 'Sort' }).selectOption('size-asc');
  const smallestFx = await page.locator('[data-subgroup="fx-not-installed"] .plugin-row .plugin-name').first().textContent();
  expect(smallestFx).toBe('openClassicVis');

  // Home/End keyboard navigation moves cleanly between first and last visible plugin rows
  const firstRowButton = page.locator('.plugin-list .plugin-row-select').first();
  await firstRowButton.focus();
  await page.keyboard.press('End');
  await expect(page.locator('.plugin-list .plugin-row-select').last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(firstRowButton).toBeFocused();

  // Updating openEDMFilter reveals post-update What's New banner, dialog, and Markdown copy
  await page.getByRole('button', { name: /^openEDMFilter\s+Filter/ }).click();
  await page.getByRole('button', { name: 'Copy release notes for openEDMFilter 1.0.0' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied?: string }).__copied)).toContain('Adds analog drive curves');
  await page.getByRole('button', { name: 'Update plugin', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Recent update notes' })).toBeVisible();
  await page.getByRole('button', { name: 'What’s new', exact: true }).click();
  const whatsNewDialog = page.getByRole('dialog', { name: 'What’s new in openEDMFilter' });
  await expect(whatsNewDialog).toBeVisible();
  await expect(whatsNewDialog).toContainText('0.9.0 → 1.0.0');
  await expectSeparatedControls(page);
  await whatsNewDialog.getByRole('button', { name: 'Copy as Markdown', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied?: string }).__copied)).toContain('## openEDMFilter (0.9.0 → 1.0.0)');
  await whatsNewDialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(whatsNewDialog).toHaveCount(0);

  // Settings displays group Standalone, group desktop shortcuts, Read-only path warning, shortcut sync, backup restore/delete, and setup export/import
  await page.evaluate(() => {
    window.__managerTest.state.pathWritable = { VST3: false, Standalone: true, backup: true };
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await page.evaluate(() => (window as unknown as { __emitMenuAction?: (action: string) => void }).__emitMenuAction?.('settings'));
  await expect(page.getByRole('heading', { name: 'Installation folders' })).toBeVisible();
  const diagnosticsSubFont = await page.locator('.diagnostics-section .section-header-row p').evaluate(el => getComputedStyle(el).fontSize);
  expect(diagnosticsSubFont).toBe('12px');
  await expect(page.getByText('Read-only', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Settings Synth Standalone (.exe)')).toBeChecked();
  await expect(page.getByLabel('Settings Synth desktop shortcuts')).toBeChecked();
  await page.getByRole('button', { name: 'Sync shortcuts now' }).click();
  await expect(page.getByText('Synced 27 desktop shortcuts.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();

  await page.getByRole('button', { name: 'Show backups' }).click();
  await expect(page.getByText('openEDMFilter-v0.9.0')).toBeVisible();
  await expectSeparatedControls(page);
  await page.getByRole('button', { name: 'Restore backup openEDMFilter-v0.9.0' }).click();
  const restoreDialog = page.getByRole('dialog', { name: 'Restore openEDMFilter?' });
  await expect(restoreDialog).toBeVisible();
  await restoreDialog.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(page.getByText('Restored openEDMFilter from backup.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await page.getByRole('button', { name: 'Delete backup openEDMFilter-v0.9.0' }).click();
  await expect(page.getByText('No backups stored yet.')).toBeVisible();

  await page.getByRole('button', { name: 'Export setup' }).click();
  await expect(page.getByText('Exported setup (1 installed plugin).')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await page.getByRole('button', { name: 'Import setup' }).click();
  await expect(page.getByRole('button', { name: 'Install imported (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Install imported (1)' }).click();
  await expect(page.getByText('Imported plugins installed.')).toBeVisible();
  await page.setViewportSize({ width: 860, height: 620 });
  await expectSeparatedControls(page);
});

test('adapts formats, group controls, shortcuts/launchers, and Settings natively to macOS, Windows, and Linux', async ({ page }) => {
  // 1. macOS: VST3 + AU + App (.app), Open App action, macOS group format toggles, no Desktop shortcuts/launchers
  await page.evaluate(() => {
    const r2 = window.__managerTest.state.plugins.find(plugin => plugin.id === 'OpenAM-R2')!;
    r2.installed = [
      { format: 'VST3', version: 'v1.0.0', path: '/Users/test/Library/Audio/Plug-Ins/VST3/OpenAM-R2.vst3', managed: true },
      { format: 'Standalone', version: 'v1.0.0', path: '/Users/test/Applications/OpenAM-R2.app', managed: true },
    ];
  });
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await expect(page.locator('.app-version')).toContainText('macOS');
  const macGlobal = page.getByRole('region', { name: 'Global install formats' });
  await expect(macGlobal.getByLabel('Global VST3')).toBeVisible();
  await expect(macGlobal.getByLabel('Global AU')).toBeVisible();
  await expect(macGlobal.getByLabel('Global App (.app)')).toBeVisible();
  await expect(macGlobal.getByLabel(/desktop/i)).toHaveCount(0);

  const macSynthGroup = page.getByRole('region', { name: 'Synth plugins' });
  await expect(macSynthGroup.getByLabel('Synth VST3')).toBeChecked();
  await expect(macSynthGroup.getByLabel('Synth AU')).toBeChecked();
  await macSynthGroup.getByLabel('Synth App (.app)').click();
  await expect(macSynthGroup.getByLabel('Synth App (.app)')).toBeChecked();
  await expect(macSynthGroup.getByLabel(/desktop/i)).toHaveCount(0);

  const macR2Row = page.locator('.plugin-row[data-plugin-id="OpenAM-R2"]');
  await expect(macR2Row.getByRole('button', { name: 'Launch OpenAM-R2 standalone' })).toContainText('Open App');
  await macR2Row.getByRole('button', { name: /^OpenAM-R2\s+Instrument/ }).click();
  await expect(page.locator('.detail-specs')).toContainText('macOS formats');
  await expect(page.locator('.detail-specs')).toContainText('VST3, AU, App (.app)');
  await expect(page.locator('.plugin-detail .launch-button')).toContainText('Open App');
  await expect(page.locator('.library-footnote')).toContainText('~/Applications');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Audio Units (AU)', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('macOS formats by group')).toBeVisible();
  await expect(page.getByLabel('Settings Synth App (.app)')).toBeChecked();
  await expect(page.getByText(/Desktop (shortcuts|launchers)/i)).toHaveCount(0);
  await expectSeparatedControls(page);

  // 2. Linux: VST3 + Standalone + Desktop launchers (.desktop), no AU/.exe/.app
  await page.evaluate(() => {
    window.__managerTest.state.platform = 'linux';
    window.__managerTest.state.arch = 'x64';
    window.__managerTest.state.settings.preferredFormats = ['VST3'];
    window.__managerTest.state.settings.groupFormats = {};
    window.__managerTest.state.settings.groupDesktopShortcuts = {};
    window.__managerTest.state.settings.paths = {
      VST3: '/home/test/.vst3',
      Standalone: '/home/test/.local/bin',
    };
    window.__managerTest.state.pathOptions = {
      VST3: [{ label: 'User folder (~/.vst3)', path: '/home/test/.vst3' }],
      Standalone: [{ label: 'User folder (~/.local/bin)', path: '/home/test/.local/bin' }],
    };
    window.__managerTest.state.plugins.forEach(plugin => {
      plugin.formats = ['VST3', 'Standalone'];
    });
    const r2 = window.__managerTest.state.plugins.find(plugin => plugin.id === 'OpenAM-R2')!;
    r2.installed = [
      { format: 'Standalone', version: 'v1.0.0', path: '/home/test/.local/bin/OpenAM-R2', managed: true },
    ];
  });
  await page.getByRole('button', { name: 'All plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  await expect(page.locator('.app-version')).toContainText('Linux');
  const linuxGlobal = page.getByRole('region', { name: 'Global install formats' });
  await expect(linuxGlobal.getByLabel('Global VST3')).toBeVisible();
  await expect(linuxGlobal.getByLabel('Global Standalone')).toBeVisible();
  await expect(linuxGlobal.getByLabel('Global desktop launchers')).toBeVisible();
  await expect(linuxGlobal.getByLabel(/\bAU\b|\.exe|\.app/i)).toHaveCount(0);

  const linuxSynthGroup = page.getByRole('region', { name: 'Synth plugins' });
  await linuxSynthGroup.getByLabel('Synth desktop launchers').click();
  await expect(linuxSynthGroup.getByLabel('Synth desktop launchers')).toBeChecked();
  await expect(page.getByRole('button', { name: /Reset custom/ })).toHaveAttribute('title', /Clear all group and plugin overrides/i);
  const missingLibraryTooltips = await page.evaluate(() =>
    [...document.querySelectorAll('button, input, select')]
      .filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .filter(el => !(el.getAttribute('title')?.trim() || el.closest('label')?.getAttribute('title')?.trim()))
      .map(el => el.getAttribute('aria-label') || el.textContent?.trim() || el.tagName)
  );
  expect(missingLibraryTooltips).toEqual([]);
  const linuxR2Row = page.locator('.plugin-row[data-plugin-id="OpenAM-R2"]');
  await expect(linuxR2Row.getByLabel('OpenAM-R2 desktop launcher')).toBeChecked();
  await expect(linuxR2Row.getByRole('button', { name: 'Launch OpenAM-R2 standalone' })).toContainText('Launch');
  await expect(page.locator('.detail-specs')).toContainText('Linux formats');
  await expect(page.locator('.detail-specs')).toContainText('VST3, Standalone');
  await expect(page.locator('.library-footnote')).toContainText('~/.vst3');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Linux formats by group')).toBeVisible();
  await expect(page.getByText('Create Desktop launchers (.desktop)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync launchers now' })).toBeVisible();
  await expect(page.getByText('Audio Units (AU)')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show backups' }).click();
  await page.getByRole('button', { name: 'Show recent activity' }).click();
  const missingSettingsTooltips = await page.evaluate(() =>
    [...document.querySelectorAll('button, input, select')]
      .filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .filter(el => !(el.getAttribute('title')?.trim() || el.closest('label')?.getAttribute('title')?.trim()))
      .map(el => el.getAttribute('aria-label') || el.textContent?.trim() || el.tagName)
  );
  expect(missingSettingsTooltips).toEqual([]);
  const dismissToast = page.getByRole('button', { name: 'Dismiss notification' });
  if (await dismissToast.count()) await dismissToast.click();
  await page.setViewportSize({ width: 860, height: 620 });
  await expectSeparatedControls(page);
});
