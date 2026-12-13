import { test as base, expect } from '@playwright/test';
import { extractExternalPageLinks } from '../src/utils/page-links.js';

const test = base.extend({
  app: async ({ page }, use) => {
    const errors = [];
    const remoteRequests = [];
    const expectedErrors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !expectedErrors.some((text) => message.text().includes(text))) errors.push(message.text());
    });
    page.on('requestfailed', (request) => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push(`${response.url()}: HTTP ${response.status()}`);
    });
    page.on('request', (request) => {
      if (new URL(request.url()).origin !== 'http://127.0.0.1:4177') remoteRequests.push(request.url());
    });

    async function load(seed = {}) {
      await page.addInitScript(async ({ projects = [], active = 0 }) => {
        const data = {};
        let rejectNextWrite = false;
        const storageListeners = new Set();
        const messageListeners = new Set();
        const event = (listeners) => ({
          addListener: (listener) => listeners.add(listener),
          removeListener: (listener) => listeners.delete(listener),
        });
        const area = {
          async get(keys) {
            return Object.fromEntries(keys.filter((key) => key in data).map((key) => [key, structuredClone(data[key])]));
          },
          async set(values) {
            if (rejectNextWrite) {
              rejectNextWrite = false;
              throw new Error('Storage full in browser regression.');
            }
            const changes = {};
            for (const [key, value] of Object.entries(values)) {
              changes[key] = { oldValue: structuredClone(data[key]), newValue: structuredClone(value) };
              data[key] = structuredClone(value);
            }
            queueMicrotask(() => storageListeners.forEach((listener) => listener(changes, 'local')));
          },
        };
        const openedUrls = [];
        const openedTabs = [];
        let activeTab = { id: 7, url: 'https://source.test/research' };
        let pageCapture = { sourceUrl: 'https://source.test/research', sourceTitle: 'Source page', links: [], truncated: false };
        const scriptCalls = [];
        let rejectNextCapture = false;
        let delayedCapture = null;
        let releaseCapture = null;
        let rejectNextOpen = false;
        let delayedSelection = null;
        let releaseSelection = null;
        let rejectSelection = false;
        const ready = Promise.all([
          import('/src/services/workspace-service.js'),
          import('/src/storage/storage.js'),
        ]).then(async ([{ createWorkspaceService }, { createStorage }]) => {
          const service = createWorkspaceService(createStorage(area));
          const created = [];
          for (const project of projects) {
            const result = await service.execute('createProject', { name: project.name });
            created.push(result.project);
            for (const input of project.links || []) {
              await service.execute('addLink', { projectId: result.project.id, input });
            }
          }
          if (created.length) await service.execute('setActiveProject', { id: created[active].id });
          return service;
        });
        window.chrome = {
          storage: { local: area, onChanged: event(storageListeners) },
          runtime: {
            getManifest: () => ({ version: '0.2.1' }),
            onMessage: event(messageListeners),
            async sendMessage(message) {
              try {
                const service = await ready;
                if (message.command === 'setActiveProject') {
                  const delay = delayedSelection;
                  delayedSelection = null;
                  if (delay) await delay;
                  if (rejectSelection) {
                    rejectSelection = false;
                    throw new Error('Selection rejected in browser regression.');
                  }
                }
                const result = message.command === 'takePendingCapture'
                  ? { pending: null } : await service.execute(message.command, message.payload);
                return { ok: true, result };
              } catch (error) {
                return { ok: false, error: error.message };
              }
            },
          },
          tabs: {
            async query(options) {
              if (!options.active || !options.currentWindow) throw new Error('Collection must query the current window active tab.');
              return activeTab ? [structuredClone(activeTab)] : [];
            },
            async create(options) {
              if (rejectNextOpen) {
                rejectNextOpen = false;
                throw new Error('Opening rejected in browser regression.');
              }
              openedUrls.push(options.url);
              openedTabs.push({ ...options, createdAt: performance.now() });
            },
          },
          scripting: {
            async executeScript(options) {
              scriptCalls.push({ target: options.target, world: options.world, args: options.args });
              const delay = delayedCapture;
              delayedCapture = null;
              if (delay) await delay;
              if (rejectNextCapture) {
                rejectNextCapture = false;
                throw new Error('Missing activeTab permission.');
              }
              return [{ frameId: 0, result: structuredClone(pageCapture) }];
            },
          },
        };
        window.__linkyardTest = {
          read: async () => (await ready).read(),
          execute: async (command, payload) => (await ready).execute(command, payload),
          failNextWrite: () => { rejectNextWrite = true; },
          setPageCapture: (value) => { pageCapture = value; },
          setActiveTab: (value) => { activeTab = value; },
          failNextCapture: () => { rejectNextCapture = true; },
          scriptCalls,
          delayNextCapture: () => { delayedCapture = new Promise((resolve) => { releaseCapture = resolve; }); },
          releaseCapture: () => releaseCapture?.(),
          openedUrls,
          openedTabs,
          failNextOpen: () => { rejectNextOpen = true; },
          feedback: (message) => messageListeners.forEach((listener) => listener({ type: 'linkyard/feedback', message })),
          delayNextSelection: () => {
            delayedSelection = new Promise((resolve) => { releaseSelection = resolve; });
          },
          releaseSelection: () => releaseSelection?.(),
          failNextSelection: () => { rejectSelection = true; },
        };
      }, seed);
      const response = await page.goto('/src/sidepanel/index.html');
      expect(response.headers()['content-security-policy']).toBe("script-src 'self'; object-src 'none'; connect-src 'none'; base-uri 'none'");
      await expect(page.locator('#loading')).toBeHidden();
      await expect(page.locator('#error-state')).toBeHidden();
      await page.evaluate(() => document.fonts.ready);
    }

    await use({
      load,
      read: () => page.evaluate(() => window.__linkyardTest.read()),
      expectError: (text) => expectedErrors.push(text),
    });
    expect(remoteRequests, 'Every script, font and image must remain local').toEqual([]);
    expect(errors, 'The real side panel should have no browser, CSP or application errors').toEqual([]);
  },
});

async function submitDialog(page, name) {
  await Promise.all([
    page.evaluate(() => new Promise((resolve) => {
      document.getElementById('dialog').addEventListener('close', () => resolve(), { once: true });
    })),
    page.getByRole('dialog').getByRole('button', { name, exact: true }).click(),
  ]);
  await expect(page.getByRole('dialog')).toBeHidden();
}

async function escapeDialog(page) {
  await Promise.all([
    page.evaluate(() => new Promise((resolve) => {
      document.getElementById('dialog').addEventListener('close', () => resolve(), { once: true });
    })),
    page.keyboard.press('Escape'),
  ]);
  await expect(page.getByRole('dialog')).toBeHidden();
}

async function openProjectAction(page, label) {
  await page.getByRole('button', { name: /^Actions for project / }).click();
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}

test('first-run guidance and project search fit narrow and wide panels', async ({ page, app }) => {
  async function checkLayout(section) {
    await expect(section).toBeVisible();
    for (const width of [260, 360, 440]) {
      await page.setViewportSize({ width, height: 980 });
      await expect(section).toBeInViewport({ ratio: 1 });
      const clipped = await section.evaluate((root) => {
        const nodes = [document.documentElement, document.body, root, ...root.querySelectorAll('h2, h3, p, label, button, .dialog-body')];
        return nodes.filter((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
          .map((node) => node.id || node.className || node.tagName);
      });
      expect(clipped, `Clipped guidance at ${width}px`).toEqual([]);
    }
  }

  await app.load();
  const welcome = page.locator('#welcome');
  await expect(welcome).toContainText(/article.*interview.*analysis/);
  await expect(welcome).toContainText('Add to LinkYard');
  await checkLayout(welcome);
  await page.getByRole('button', { name: 'About LinkYard' }).click();
  await checkLayout(page.getByRole('dialog', { name: 'About LinkYard' }));
  await escapeDialog(page);
  await welcome.getByRole('button', { name: 'Create project' }).click();
  await checkLayout(page.getByRole('dialog', { name: 'New project' }));
  await page.getByRole('textbox', { name: 'Name' }).fill('Vienna rents');
  await submitDialog(page, 'Create');

  const empty = page.locator('#empty-links');
  await expect(empty).toContainText(/Right-click.*URL/);
  await checkLayout(empty);
  await empty.getByRole('button', { name: 'Enter URL' }).click();
  await page.getByRole('textbox', { name: 'URL' }).fill('https://example.test/rents');
  await submitDialog(page, 'Add');
  const search = page.getByRole('searchbox', { name: 'Search links' });
  const status = page.getByRole('tabpanel').getByRole('status');
  await expect(search).toHaveAccessibleDescription(/this project.*page where you found/);
  await search.fill('rents');
  await expect(status).toHaveText('1 matching link in Vienna rents');
  await expect(page.locator('#list-summary')).toHaveText('1 OF 1 LINK');
  await search.fill('unrelated');
  await expect(status).toHaveText('0 matching links in Vienna rents');
  await expect(page.locator('#no-results')).toContainText('this project');
  await checkLayout(page.locator('#no-results'));
});

test('projects and links persist through create, deduplication, search, rename and deletion', async ({ page, app }) => {
  await app.load();
  await expect(page.locator('#welcome')).toBeVisible();
  await page.locator('#new-project').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Research');
  await submitDialog(page, 'Create');
  await expect(page.getByRole('tab', { name: 'Research 0', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#new-project')).toBeFocused();

  for (const url of ['https://example.com/article#reading', 'https://example.com/article/', 'https://other.test/notes']) {
    await page.locator('#add-link').click();
    await expect(page.getByRole('textbox', { name: 'URL', exact: true })).toBeFocused();
    await page.getByRole('textbox', { name: 'URL', exact: true }).fill(url);
    await submitDialog(page, 'Add');
  }
  await expect(page.locator('#link-list > li')).toHaveCount(2);
  await expect(page.getByRole('tab', { name: 'Research 2', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect((await app.read()).links).toHaveLength(2);

  await page.getByRole('searchbox', { name: 'Search links' }).fill('example.com');
  await expect(page.locator('#link-list > li')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search links' }).fill('not-in-this-project');
  await expect(page.locator('#no-results')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('#search')).toBeFocused();
  await expect(page.locator('#link-list > li')).toHaveCount(2);
  await page.getByRole('link', { name: 'example.com', exact: true }).click();
  expect(await page.evaluate(() => window.__linkyardTest.openedUrls)).toEqual(['https://example.com/article#reading']);

  await openProjectAction(page, 'Rename project…');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Renamed research');
  await submitDialog(page, 'Save');
  await expect(page.getByRole('tab', { name: 'Renamed research 2', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#project-menu')).toHaveAccessibleName('Actions for project Renamed research');
  await expect(page.locator('#project-menu')).toBeFocused();
  expect((await app.read()).projects[0].name).toBe('Renamed research');

  await openProjectAction(page, 'Delete project…');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('#project-menu')).toBeFocused();
  await openProjectAction(page, 'Delete project…');
  await submitDialog(page, 'Delete project');
  await expect(page.locator('#welcome')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  const workspace = await app.read();
  expect(workspace.projects).toEqual([]);
  expect(workspace.links).toEqual([]);
});

test('navigation keeps creation actions beside their context and search independent after project changes', async ({ page, app }) => {
  await app.load({ projects: [{
    name: 'Research', links: [{ url: 'https://research.test/article', title: 'Research article' }],
  }] });
  const newProject = page.getByRole('button', { name: 'New project', exact: true });
  const addLink = page.getByRole('button', { name: 'Add link', exact: true });
  const search = page.getByRole('searchbox', { name: 'Search links', exact: true });
  const panel = page.locator('#project-panel');
  await expect(newProject).toHaveText('New project');
  await expect(newProject).toHaveClass(/oj-button-ghost/);
  await expect(newProject).toHaveClass(/oj-button-compact/);
  await expect(addLink).toHaveText('Add link');
  await expect(addLink).toHaveClass(/oj-button-primary/);
  expect(await newProject.evaluate((button) => ({
    inTabList: Boolean(button.closest('[role="tablist"]')),
    isTab: button.getAttribute('role') === 'tab',
    selected: button.getAttribute('aria-selected'),
  }))).toEqual({ inTabList: false, isTab: false, selected: null });
  await expect(page.getByRole('navigation', { name: 'Projects' }).getByRole('button', { name: 'New project', exact: true })).toBeVisible();
  await expect(page.locator('#project-name, #link-count')).toHaveCount(0);
  await expect(panel.getByText('Research', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Research 1', exact: true }).locator('.tab-count')).toHaveText('1');
  await expect(page.locator('.search-field #add-link')).toHaveCount(0);
  await expect(page.getByText('Search links', { exact: true })).toBeVisible();
  await expect(search).toHaveAttribute('placeholder', 'Title, domain or URL…');
  await page.screenshot({ path: test.info().outputPath('linkyard-oj-single-project-360.png'), fullPage: true });

  // A short tab group must not stretch away from its creation action.
  await page.setViewportSize({ width: 1024, height: 800 });
  const tabsBounds = await page.getByRole('tab', { name: 'Research 1', exact: true }).boundingBox();
  const newBounds = await newProject.boundingBox();
  expect(newBounds.x - (tabsBounds.x + tabsBounds.width)).toBeGreaterThanOrEqual(0);
  expect(newBounds.x - (tabsBounds.x + tabsBounds.width)).toBeLessThanOrEqual(12);
  await newProject.click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Archive');
  await submitDialog(page, 'Create');
  await expect(page.getByRole('tab', { name: 'Archive 0', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Research 1', exact: true }).click();
  await search.fill('Research');
  await page.getByRole('tab', { name: 'Archive 0', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(page.locator('#project-menu')).toHaveAccessibleName('Actions for project Archive');
  await search.fill('archive.test');
  await addLink.click();
  const url = page.getByRole('textbox', { name: 'URL', exact: true });
  await expect(url).toHaveValue('');
  await url.fill('https://archive.test/collected');
  await submitDialog(page, 'Add');
  await expect(addLink).toBeFocused();
  await expect(search).toHaveValue('archive.test');
  await expect(page.getByRole('link', { name: 'archive.test', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Archive 1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Research 1', exact: true })).toBeVisible();
  const workspace = await app.read();
  expect(workspace.links.find((link) => link.url === 'https://archive.test/collected').projectId).toBe(workspace.projects[1].id);

  const about = page.getByRole('button', { name: 'About LinkYard', exact: true });
  await expect(page.locator('header').getByRole('button')).toHaveCount(1);
  await expect(page.locator('header').getByRole('button')).toHaveAccessibleName('About LinkYard');
  await expect(page.locator('#workspace-menu')).toHaveCount(0);
  await expect(page.getByText(/Export all/)).toHaveCount(0);
  await about.click();
  await expect(page.getByRole('dialog', { name: 'About LinkYard', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Your projects stay in this Chrome profile.');
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Oliver Jessner', exact: true })).toHaveAttribute('href', 'https://oliverjessner.at');
  await submitDialog(page, 'Got it');
  await expect(about).toBeFocused();
  await page.locator('#project-menu').click();
  await expect(page.getByRole('menuitem', { name: 'Export as TXT', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Export all as TXT', exact: true })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Rename project…', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Archive');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Renamed archive');
  await submitDialog(page, 'Save');
  await expect(page.locator('#project-menu')).toHaveAccessibleName('Actions for project Renamed archive');
  await expect(page.getByRole('tab', { name: 'Renamed archive 1', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect((await app.read()).projects.map((project) => project.name)).toEqual(['Research', 'Renamed archive']);
  await page.getByRole('button', { name: 'Actions for archive.test', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Rename link…', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Rename project…', exact: true })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Export all as TXT', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 360, height: 800 });
  const addBounds = await addLink.boundingBox();
  const projectMenuBounds = await page.locator('#project-menu').boundingBox();
  const searchBounds = await search.boundingBox();
  const panelBounds = await panel.boundingBox();
  expect(addBounds.x + addBounds.width).toBeLessThanOrEqual(projectMenuBounds.x);
  expect(searchBounds.y).toBeGreaterThan(addBounds.y + addBounds.height);
  expect(searchBounds.x).toBeCloseTo(panelBounds.x, 0);
  expect(searchBounds.width).toBeCloseTo(panelBounds.width, 0);
});

test('Copy all links copies plain URLs in project order even when search hides links', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Research', links: [
      { url: 'https://research.test/first?view=1&lang=en#intro', title: 'First article', sourceUrl: 'https://source.test/' },
      { url: 'http://research.test/second', title: 'Second article' },
    ] },
    { name: 'Other', links: [{ url: 'https://other.test/' }] },
    { name: 'Empty' },
  ] });
  const before = await app.read();
  await page.evaluate(() => {
    window.__linkyardTest.writes = [];
    navigator.clipboard.writeText = async (text) => { window.__linkyardTest.writes.push(text); };
  });
  const urls = await page.locator('#link-list a').evaluateAll((anchors) => anchors.map((a) => a.href));
  expect(urls).toHaveLength(2);
  await page.getByRole('searchbox').fill('Second article');
  await expect(page.locator('#link-list > li')).toHaveCount(1);
  await openProjectAction(page, 'Copy all links');
  await expect(page.locator('.oj-toast-message')).toHaveText('All links copied');
  await expect(page.locator('#project-menu')).toBeFocused();
  expect(await app.read()).toEqual(before);
  await page.getByRole('tab', { name: 'Other 1' }).click();
  await openProjectAction(page, 'Copy all links');
  await page.getByRole('tab', { name: 'Empty 0' }).click();
  await page.locator('#project-menu').click();
  await expect(page.getByRole('menuitem', { name: 'Copy all links' })).toBeDisabled();
  expect(await page.evaluate(() => window.__linkyardTest.writes)).toEqual([urls.join('\n'), 'https://other.test/']);
});

test('Copy all links reports denied clipboard access without claiming success', async ({ page, app }) => {
  await app.load({ projects: [{ name: 'Reading', links: [{ url: 'https://reading.test/' }] }] });
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  });
  app.expectError('Could not copy links.');
  await openProjectAction(page, 'Copy all links');
  await expect(page.locator('.oj-toast-danger')).toContainText('Could not copy links. Try again or export as TXT.');
  await expect(page.getByText('All links copied')).toHaveCount(0);
});

test('Open all links opens the whole selected project in background tabs one second apart', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Research', links: [
      { url: 'https://research.test/first', title: 'First article' },
      { url: 'https://research.test/second', title: 'Second article' },
      { url: 'https://research.test/third', title: 'Third article' },
    ] },
    { name: 'Archive', links: [{ url: 'https://archive.test/article', title: 'Archive article' }] },
  ] });
  const expectedUrls = await page.locator('#link-list a').evaluateAll((links) => links.map((link) => link.href));
  expect(expectedUrls).toHaveLength(3);
  await page.getByRole('searchbox', { name: 'Search links' }).fill('Second article');
  await expect(page.locator('#link-list > li')).toHaveCount(1);
  const projectMenu = page.getByRole('button', { name: 'Actions for project Research', exact: true });
  const openAll = page.getByRole('menuitem', { name: 'Open all links', exact: true });
  await projectMenu.click();
  await expect(openAll).toBeEnabled();
  await openAll.click();
  await expect.poll(() => page.evaluate(() => window.__linkyardTest.openedTabs.length)).toBe(1);
  await projectMenu.click();
  await expect(openAll).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Archive 1', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Archive article', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for project Archive', exact: true }).click();
  await expect(openAll).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__linkyardTest.openedTabs.length)).toBe(3);
  const opened = await page.evaluate(() => window.__linkyardTest.openedTabs);
  expect(opened.map((tab) => tab.url)).toEqual(expectedUrls);
  expect(opened.every((tab) => tab.active === false)).toBe(true);
  for (let index = 1; index < opened.length; index += 1) {
    expect(opened[index].createdAt - opened[index - 1].createdAt).toBeGreaterThanOrEqual(1000);
  }
  await page.getByRole('button', { name: 'Actions for project Archive', exact: true }).click();
  await expect(openAll).toBeEnabled();
  await page.keyboard.press('Escape');
});

test('TXT import adds only to its project and reports skipped duplicates and invalid lines', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Research', links: [{ url: 'https://existing.test/article', title: 'Existing article' }] },
    { name: 'Archive', links: [{ url: 'https://shared.test/article', title: 'Archived article' }] },
  ] });
  const before = await app.read();
  await openProjectAction(page, 'Import TXT…');
  const dialog = page.getByRole('dialog', { name: 'Import TXT', exact: true });
  await expect(dialog).toContainText('Add links to “Research”');
  const file = dialog.getByLabel('TXT file', { exact: true });
  await expect(file).toBeFocused();
  await expect(file).toHaveAttribute('accept', '.txt,text/plain');
  await file.setInputFiles({ name: 'links.TXT', mimeType: 'text/plain', buffer: Buffer.from([
    '\uFEFF https://first.test/one#reading ', '', 'https://existing.test/article/#same',
    'https://first.test/one', 'javascript:alert(1)', 'not a URL', 'https://shared.test/article',
  ].join('\r\n')) });
  await submitDialog(page, 'Import');
  await expect(page.locator('#project-menu')).toBeFocused();
  await expect(page.locator('#link-list > li')).toHaveCount(3);
  await expect(page.getByRole('tab', { name: 'Research 3', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.oj-toast-message')).toHaveText('Imported 2 links into Research. Skipped 2 duplicates and 2 invalid lines.');
  const after = await app.read();
  expect(after.links.slice(0, 2)).toEqual(before.links);
  expect(after.links.slice(2).map((item) => item.projectId)).toEqual([before.projects[0].id, before.projects[0].id]);
  expect(after.projects[1]).toEqual(before.projects[1]);
  expect(await page.evaluate(() => window.__linkyardTest.openedUrls)).toEqual([]);

  await openProjectAction(page, 'Import TXT…');
  await file.setInputFiles({ name: 'repeat.txt', mimeType: 'text/plain', buffer: Buffer.from('https://first.test/one') });
  await submitDialog(page, 'Import');
  await expect(page.locator('.oj-toast-message').last()).toHaveText('Imported 0 links into Research. Skipped 1 duplicate.');
  expect(await app.read()).toEqual(after);
});

test('TXT import validates files and lets users retry a failed storage write without partial imports', async ({ page, app }) => {
  await app.load({ projects: [{ name: 'Research' }] });
  const before = await app.read();
  await openProjectAction(page, 'Import TXT…');
  const dialog = page.getByRole('dialog', { name: 'Import TXT', exact: true });
  const file = dialog.getByLabel('TXT file', { exact: true });
  const submit = dialog.getByRole('button', { name: 'Import', exact: true });
  await submit.click();
  await expect(file).toHaveAttribute('aria-invalid', 'true');
  for (const [name, buffer, message] of [
    ['links.json', Buffer.from('https://first.test'), 'Choose a .txt file.'],
    ['empty.txt', Buffer.from(' \r\n\n'), 'This TXT file contains no links.'],
    ['large.txt', Buffer.alloc(1024 * 1024 + 1, 32), 'TXT files can be up to 1 MB.'],
    ['encoding.txt', Buffer.from([0xff, 0xfe, 0x68, 0x00]), 'Could not read this file. Choose a UTF-8 TXT file.'],
  ]) {
    await file.setInputFiles({ name, mimeType: 'text/plain', buffer });
    app.expectError(message);
    await submit.click();
    await expect(dialog.getByRole('alert')).toHaveText(message);
    await expect(file).toBeFocused();
    expect(await app.read()).toEqual(before);
  }
  await file.setInputFiles({ name: 'links.txt', mimeType: 'text/plain', buffer: Buffer.from('https://first.test\nhttps://second.test') });
  app.expectError('Storage full in browser regression.');
  await page.evaluate(() => window.__linkyardTest.failNextWrite());
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText('Storage full in browser regression.');
  await expect(submit).toBeEnabled();
  expect(await app.read()).toEqual(before);
  await submitDialog(page, 'Import');
  await expect(page.locator('#link-list > li')).toHaveCount(2);
  await expect(page.locator('.oj-toast-message')).toHaveText('Imported 2 links into Research.');
});

test('TXT import keeps the chosen destination when another panel switches the active project', async ({ page, app }) => {
  await app.load({ projects: [{ name: 'Research' }, { name: 'Archive' }] });
  const before = await app.read();
  await openProjectAction(page, 'Import TXT…');
  await page.getByLabel('TXT file', { exact: true }).setInputFiles({
    name: 'links.txt', mimeType: 'text/plain', buffer: Buffer.from('https://first.test'),
  });
  await page.evaluate((id) => window.__linkyardTest.execute('setActiveProject', { id }), before.projects[1].id);
  await expect(page.getByRole('tab', { name: 'Archive 0', exact: true })).toHaveAttribute('aria-selected', 'true');
  await submitDialog(page, 'Import');
  const after = await app.read();
  expect(after.links).toHaveLength(1);
  expect(after.links[0].projectId).toBe(before.projects[0].id);
  expect(after.settings.activeProjectId).toBe(before.projects[1].id);
  await expect(page.locator('#link-list > li')).toHaveCount(0);
  await expect(page.locator('.oj-toast-message')).toHaveText('Imported 1 link into Research.');
});

test('TXT import dialog fits narrow panels and cancellation never changes stored links', async ({ page, app }) => {
  await app.load({ projects: [{ name: 'Research project '.repeat(7).slice(0, 100) }] });
  const before = await app.read();
  for (const width of [260, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator('#project-menu').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('i');
    await expect(page.getByRole('menuitem', { name: 'Import TXT…', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Import TXT', exact: true });
    await dialog.getByLabel('TXT file', { exact: true }).setInputFiles({
      name: `${'a-long-file-name-'.repeat(8)}.txt`, mimeType: 'text/plain', buffer: Buffer.from('https://first.test'),
    });
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`linkyard-txt-import-${width}.png`), fullPage: true });
    if (width === 260) await escapeDialog(page);
    else await submitDialog(page, 'Cancel');
    await expect(page.locator('#project-menu')).toBeFocused();
    expect(await app.read()).toEqual(before);
  }
});

test('Collect external links appends to the selected project with titles, source metadata and duplicate feedback', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Research', links: [{ url: 'https://existing.test/article', title: 'Existing article' }] },
    { name: 'Archive', links: [{ url: 'https://shared.test/article', title: 'Archived article' }] },
  ] });
  const before = await app.read();
  await page.evaluate(() => window.__linkyardTest.setPageCapture({
    sourceUrl: 'https://source.test/research', sourceTitle: 'Research sources', truncated: false,
    links: [
      { url: 'https://new.test/article#reading', title: 'New article' },
      { url: 'https://new.test/article/', title: 'Duplicate article' },
      { url: 'https://existing.test/article#same', title: 'Existing article' },
      { url: 'https://shared.test/article', title: 'Shared article' },
      { url: 'https://source.test/internal', title: 'Internal' }, { url: 'javascript:alert(1)', title: 'Unsafe' },
    ],
  }));
  const collect = page.getByRole('button', { name: 'Collect external links', exact: true });
  await expect(collect).toBeVisible();
  await collect.click();
  await expect(collect).toBeEnabled();
  await expect(collect).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.oj-toast-message')).toHaveText('Added 2 external links to Research. Skipped 2 duplicates and 2 unsupported links.');
  await expect(collect).toBeFocused();
  await expect(page.locator('#link-list > li')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'New article', exact: true })).toHaveAttribute('href', 'https://new.test/article#reading');
  await expect(page.getByRole('tab', { name: 'Research 3', exact: true })).toHaveAttribute('aria-selected', 'true');
  const after = await app.read();
  expect(after.links.slice(0, 2)).toEqual(before.links);
  expect(after.links.slice(2).map((item) => [item.projectId, item.sourceUrl, item.sourceTitle])).toEqual([
    [before.projects[0].id, 'https://source.test/research', 'Research sources'],
    [before.projects[0].id, 'https://source.test/research', 'Research sources'],
  ]);
  expect(after.projects[1]).toEqual(before.projects[1]);
  expect(await page.evaluate(() => window.__linkyardTest.openedUrls)).toEqual([]);
  expect(await page.evaluate(() => window.__linkyardTest.scriptCalls.map(({ target, world }) => ({ target, world })))).toEqual([
    { target: { tabId: 7 }, world: 'ISOLATED' },
  ]);
  for (const width of [260, 360]) {
    await page.setViewportSize({ width, height: 800 });
    const bounds = await collect.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`linkyard-external-links-${width}.png`), fullPage: true });
  }
});

test('Collect external links keeps its destination and blocks repeated clicks while collection is pending', async ({ page, app }) => {
  await app.load({ projects: [{ name: 'Research' }, { name: 'Archive' }] });
  const before = await app.read();
  await page.evaluate(() => {
    window.__linkyardTest.setPageCapture({
      sourceUrl: 'https://source.test/research', sourceTitle: 'Sources', links: [{ url: 'https://new.test/article' }],
    });
    window.__linkyardTest.delayNextCapture();
  });
  const collect = page.getByRole('button', { name: 'Collect external links', exact: true });
  await collect.click();
  await expect(collect).toBeDisabled();
  await expect(collect).toHaveAttribute('aria-busy', 'true');
  await collect.evaluate((button) => button.click());
  await page.getByRole('tab', { name: 'Archive 0', exact: true }).click();
  await expect(collect).toBeDisabled();
  expect(await page.evaluate(() => window.__linkyardTest.scriptCalls.length)).toBe(1);
  await page.evaluate(() => window.__linkyardTest.releaseCapture());
  await expect(collect).toBeEnabled();
  await expect(page.locator('.oj-toast-message')).toHaveText('Added 1 external link to Research.');
  await expect(page.getByRole('tab', { name: 'Archive 0', exact: true })).toBeFocused();
  const after = await app.read();
  expect(after.links).toHaveLength(1);
  expect(after.links[0].projectId).toBe(before.projects[0].id);
  expect(after.settings.activeProjectId).toBe(before.projects[1].id);
  await expect(page.locator('#link-list > li')).toHaveCount(0);
});

test('Collect external links handles inaccessible tabs and storage errors and remains usable for retry', async ({ page, app }) => {
  await app.load({ projects: [{ name: 'Research' }] });
  const before = await app.read();
  const collect = page.getByRole('button', { name: 'Collect external links', exact: true });
  for (const [tab, message] of [
    [{ id: 7 }, 'Click the LinkYard toolbar icon'],
    [{ id: 7, url: 'chrome://settings' }, 'Open an HTTP/HTTPS web page'],
    [{ id: 7, url: 'https://chromewebstore.google.com/detail/test' }, 'Chrome does not allow collection from the Chrome Web Store'],
  ]) {
    await page.evaluate((value) => window.__linkyardTest.setActiveTab(value), tab);
    app.expectError(message);
    await collect.click();
    await expect(page.locator('.oj-toast-message').last()).toContainText(message);
    await expect(collect).toBeEnabled();
    expect(await app.read()).toEqual(before);
  }
  expect(await page.evaluate(() => window.__linkyardTest.scriptCalls.length)).toBe(0);
  await page.evaluate(() => {
    window.__linkyardTest.setActiveTab({ id: 7, url: 'https://source.test/research' });
    window.__linkyardTest.setPageCapture({ sourceUrl: 'https://source.test/research', links: [{ url: 'https://new.test/article' }] });
    window.__linkyardTest.failNextCapture();
  });
  await collect.click();
  await expect(page.locator('.oj-toast-message').last()).toContainText('Click the LinkYard toolbar icon');
  await expect(collect).toBeEnabled();
  app.expectError('Storage full in browser regression.');
  await page.evaluate(() => window.__linkyardTest.failNextWrite());
  await collect.click();
  await expect(page.locator('.oj-toast-message').last()).toHaveText('Storage full in browser regression.');
  await expect(collect).toBeEnabled();
  expect(await app.read()).toEqual(before);
  await collect.click();
  await expect(page.locator('.oj-toast-message').last()).toHaveText('Added 1 external link to Research.');
  await expect(page.locator('#link-list > li')).toHaveCount(1);
});

test('Collect external links reports empty and limited collections without claiming a full import', async ({ page, app }) => {
  await app.load({ projects: [{ name: 'Research' }] });
  const before = await app.read();
  const collect = page.getByRole('button', { name: 'Collect external links', exact: true });
  await collect.click();
  await expect(page.locator('.oj-toast-message')).toHaveText('No external links found on this page.');
  expect(await app.read()).toEqual(before);
  await page.evaluate(() => window.__linkyardTest.setPageCapture({
    sourceUrl: 'https://source.test/research', links: [{ url: 'https://new.test/article' }], truncated: true,
  }));
  await collect.click();
  await expect(page.locator('.oj-toast-message').last()).toHaveText('Added 1 external link to Research. Collection limit reached. Some links were left out.');
});

test('page extractor reads actual anchors, resolves base URLs and excludes internal, unsafe and frame links', async ({ page }) => {
  await page.route('https://www.source.test/research', (route) => route.fulfill({
    contentType: 'text/html', body: `<!doctype html><title>Research sources</title>
      <base href="https://cdn.external.test/base/">
      <a href="https://source.test/internal">Internal host</a>
      <a href="http://www.source.test/internal">Same host with www</a>
      <a href="https://external.test/article#reading">  An external\n article  </a>
      <a href="relative">Relative external base</a>
      <a href="//other.test/notes" aria-label="Notes"></a>
      <a href="https://external.test/article/#duplicate" title="Duplicate"></a>
      <a href="mailto:hi@other.test">Mail</a><a href="javascript:window.__executed = true">Script</a>
      <a href="file:///tmp/test">File</a><a href="https://user:password@other.test">Credentials</a>
      <a href="http://[invalid">Invalid</a>
      <a href="https://image.test"><img alt="Image article"></a>
      <map><area href="https://area.test/" alt="Area article" title="Area title"></map>
      <iframe srcdoc='<a href="https://frame.test">Frame</a>'></iframe>`,
  }));
  await page.goto('https://www.source.test/research');
  const result = await page.evaluate(extractExternalPageLinks, { maxLinks: 100, maxBytes: 100_000 });
  expect(result.sourceUrl).toBe('https://www.source.test/research');
  expect(result.sourceTitle).toBe('Research sources');
  expect(result.links).toEqual([
    { url: 'https://external.test/article#reading', title: 'An external article' },
    { url: 'https://cdn.external.test/base/relative', title: 'Relative external base' },
    { url: 'https://other.test/notes', title: 'Notes' },
    { url: 'https://external.test/article/#duplicate', title: 'Duplicate' },
    { url: 'https://image.test/', title: 'Image article' },
    { url: 'https://area.test/', title: 'Area title' },
  ]);
  expect(result.truncated).toBe(false);
  expect(await page.evaluate(() => window.__executed)).toBeUndefined();
  const limited = await page.evaluate(extractExternalPageLinks, { maxLinks: 2, maxBytes: 100_000 });
  expect(limited.links).toHaveLength(2);
  expect(limited.truncated).toBe(true);
  const bytes = new TextEncoder().encode(JSON.stringify(result.links.slice(0, 1))).byteLength;
  const byteLimited = await page.evaluate(extractExternalPageLinks, { maxLinks: 100, maxBytes: bytes });
  expect(byteLimited.links).toEqual(result.links.slice(0, 1));
  expect(byteLimited.truncated).toBe(true);
});

test('Open all links is disabled for an empty project and recovers after a failed opening', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Empty' },
    { name: 'Reading', links: [{ url: 'https://reading.test/article', title: 'Reading article' }] },
  ] });
  await page.getByRole('button', { name: 'Actions for project Empty', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Open all links', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Reading 1', exact: true }).click();
  app.expectError('Opening rejected in browser regression.');
  await page.evaluate(() => window.__linkyardTest.failNextOpen());
  await openProjectAction(page, 'Open all links');
  await expect(page.locator('.oj-toast-danger')).toContainText('Opening rejected in browser regression.');
  expect(await page.evaluate(() => window.__linkyardTest.openedUrls)).toEqual([]);
  await page.getByRole('button', { name: 'Actions for project Reading', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Open all links', exact: true })).toBeEnabled();
  await page.getByRole('menuitem', { name: 'Open all links', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__linkyardTest.openedUrls)).toEqual(['https://reading.test/article']);
  expect((await page.evaluate(() => window.__linkyardTest.openedTabs))[0].active).toBe(false);
});

test('a single long project keeps New project directly after its visible tab', async ({ page, app }) => {
  const name = 'A research project with a deliberately long name '.repeat(2).slice(0, 100);
  await app.load({ projects: [{ name }] });
  await page.setViewportSize({ width: 1024, height: 800 });
  const tab = page.getByRole('tab', { name: `${name} 0`, exact: true });
  const newProject = page.getByRole('button', { name: 'New project', exact: true });
  const tabBounds = await tab.boundingBox();
  const newBounds = await newProject.boundingBox();
  const gap = newBounds.x - (tabBounds.x + tabBounds.width);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(12);
  expect(newBounds.y).toBeLessThan(tabBounds.y + tabBounds.height);
  expect(newBounds.y + newBounds.height).toBeGreaterThan(tabBounds.y);
  await expect(tab.locator('.tab-count')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('linkyard-oj-single-long-project-1024.png'), fullPage: true });
});

test('link dropdown renames the selected link, validates names and updates search', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Research', links: [
      { url: 'https://example.test/article#reading', title: 'Original article', sourceUrl: 'https://source.test/discussion' },
      { url: 'https://other.test/notes', title: 'Other notes' },
    ] },
    { name: 'Archive', links: [{ url: 'https://example.test/article#reading', title: 'Original article' }] },
  ] });
  const before = await app.read();
  const linkMenu = page.getByRole('button', { name: 'Actions for Original article', exact: true });
  await linkMenu.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('r');
  await expect(page.getByRole('menuitem', { name: 'Rename link…', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await expect(page.getByRole('dialog', { name: 'Rename link', exact: true })).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Original article');
  await name.fill('Cancelled name');
  await submitDialog(page, 'Cancel');
  await expect(linkMenu).toBeFocused();
  expect(await app.read()).toEqual(before);

  await linkMenu.click();
  await page.getByRole('menuitem', { name: 'Rename link…', exact: true }).click();
  await name.fill('   ');
  app.expectError('Give your link a name.');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Give your link a name.');
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toBeFocused();
  expect(await app.read()).toEqual(before);
  await name.fill('  Renamed research  ');
  await name.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Actions for Renamed research', exact: true })).toBeFocused();
  const renamed = page.getByRole('link', { name: 'Renamed research', exact: true });
  await expect(renamed).toHaveAttribute('href', 'https://example.test/article#reading');
  await expect(page.getByRole('tab', { name: 'Research 2', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.oj-toast-message')).toHaveText('Link renamed');
  const after = await app.read();
  expect(after.links[0]).toEqual({ ...before.links[0], title: 'Renamed research' });
  expect(after.links.slice(1)).toEqual(before.links.slice(1));

  await page.getByRole('searchbox', { name: 'Search links' }).fill('Renamed research');
  await expect(page.locator('#link-list > li')).toHaveCount(1);
  await renamed.click();
  expect(await page.evaluate(() => window.__linkyardTest.openedUrls)).toEqual(['https://example.test/article#reading']);
  await page.getByRole('searchbox', { name: 'Search links' }).fill('Original article');
  await expect(page.locator('#no-results')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search links' }).fill('Renamed research');
  await page.getByRole('button', { name: 'Actions for Renamed research', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Rename link…', exact: true }).click();
  await name.fill('Final article');
  await submitDialog(page, 'Save');
  await expect(page.locator('#no-results')).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search links' })).toBeFocused();
  expect((await app.read()).links[0].title).toBe('Final article');
});

test('project tabs activate with click, arrows and Home/End while retaining real panel content', async ({ page, app }) => {
  await app.load({ projects: ['Research', 'Archive', 'Reading'].map((name) => ({
    name, links: [{ url: `https://${name.toLowerCase()}.test/article`, title: `${name} article` }],
  })) });

  async function selected(name, focused = true) {
    const tab = page.getByRole('tab', { name: `${name} 1`, exact: true });
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    if (focused) await expect(tab).toBeFocused();
    await expect(page.locator('#project-menu')).toHaveAccessibleName(`Actions for project ${name}`);
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
    await expect(page.getByRole('tabpanel').locator('#project-panel')).toBeVisible();
    await expect(page.getByRole('link', { name: `${name} article`, exact: true })).toBeVisible();
    await expect.poll(async () => {
      const workspace = await app.read();
      return workspace.projects.find((project) => project.id === workspace.settings.activeProjectId).name;
    }).toBe(name);
  }

  await page.getByRole('tab', { name: 'Archive 1', exact: true }).click();
  await selected('Archive');
  for (const [key, name] of [
    ['ArrowRight', 'Reading'], ['Home', 'Research'], ['End', 'Reading'],
    ['ArrowRight', 'Research'], ['ArrowLeft', 'Reading'],
  ]) {
    await page.keyboard.press(key);
    await selected(name);
  }
  await expect(page.locator('[role="tab"][tabindex="0"]')).toHaveCount(1);
  const relationships = await page.locator('[role="tab"]').evaluateAll((tabs) => tabs.map((tab) => {
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    return { id: panel?.id, labelledBy: panel?.getAttribute('aria-labelledby') === tab.id };
  }));
  expect(new Set(relationships.map((panel) => panel.id)).size).toBe(3);
  expect(relationships.every((panel) => panel.id && panel.labelledBy)).toBe(true);

  // A slow background write must not expose another project's links/actions.
  await page.evaluate(() => window.__linkyardTest.delayNextSelection());
  await page.getByRole('tab', { name: 'Archive 1', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Archive 1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#project-menu')).toHaveAccessibleName('Actions for project Archive');
  await expect(page.getByRole('link', { name: 'Archive article', exact: true })).toBeVisible();
  const beforeSelection = await app.read();
  expect(beforeSelection.projects.find((project) => project.id === beforeSelection.settings.activeProjectId).name).toBe('Reading');
  await openProjectAction(page, 'Rename project…');
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Archive');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__linkyardTest.releaseSelection());
  await selected('Archive', false);

  app.expectError('Selection rejected in browser regression.');
  await page.evaluate(() => window.__linkyardTest.failNextSelection());
  await page.getByRole('tab', { name: 'Research 1', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Archive 1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#project-menu')).toHaveAccessibleName('Actions for project Archive');
  await expect(page.getByRole('link', { name: 'Archive article', exact: true })).toBeVisible();
  await expect(page.locator('.oj-toast-danger')).toContainText('Selection rejected in browser regression.');
});

test('About switches the whole panel to light mode and remembers both choices across reloads', async ({ page, app }) => {
  await page.setViewportSize({ width: 260, height: 540 });
  await page.emulateMedia({ colorScheme: 'light' });
  await app.load({ projects: [{ name: 'Research', links: [{ url: 'https://example.test/' }] }] });
  const root = page.locator('html');
  const about = page.getByRole('button', { name: 'About LinkYard' });
  const toggle = page.getByRole('switch', { name: 'Light mode' });
  const background = () => page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
  const dark = await background();
  const before = await app.read();
  await expect(root).toHaveAttribute('data-oj-theme', 'dark');
  await about.click();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();
  await expect(root).toHaveAttribute('data-oj-theme', 'light');
  await expect(root).toHaveCSS('color-scheme', 'light');
  expect(await background()).not.toBe(dark);
  expect(await page.getByRole('dialog').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await escapeDialog(page);
  await expect(about).toBeFocused();
  expect(await app.read()).toEqual(before);
  await page.reload();
  await expect(page.locator('#project-menu')).toBeVisible();
  await expect(root).toHaveAttribute('data-oj-theme', 'light');
  await about.click();
  await expect(toggle).toBeChecked();
  await page.getByText('Light mode', { exact: true }).click();
  await expect(toggle).not.toBeChecked();
  await submitDialog(page, 'Got it');
  await expect(about).toBeFocused();
  await page.reload();
  await expect(root).toHaveAttribute('data-oj-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', dark);
});

test('Light mode still works for the open panel when saving the preference fails', async ({ page, app }) => {
  await app.load();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError'); };
  });
  await page.locator('#about-linkyard').click();
  await page.getByText('Light mode', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-oj-theme', 'light');
  await expect(page.getByRole('dialog')).toContainText('This preference could not be saved.');
  await expect(page.getByRole('dialog').getByRole('status')).toBeVisible();
  await submitDialog(page, 'Got it');
  await expect(page.locator('#welcome')).toBeVisible();
});

test('the header opens About, OJ menus support keyboard dismissal and duplicate moves keep the dialog actionable', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Source', links: [{ url: 'https://example.test/shared', title: 'Shared article' }] },
    { name: 'Target', links: [{ url: 'https://example.test/shared/', title: 'Existing article' }] },
    { name: 'Empty' },
  ] });
  const about = page.getByRole('button', { name: 'About LinkYard', exact: true });
  await about.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'About LinkYard', exact: true })).toBeVisible();
  await escapeDialog(page);
  await expect(about).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog', { name: 'About LinkYard', exact: true })).toBeVisible();
  await submitDialog(page, 'Got it');
  await expect(about).toBeFocused();
  await expect(page.getByRole('menu')).toBeHidden();

  const projectMenu = page.locator('#project-menu');
  await projectMenu.focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Delete project…', exact: true })).toBeFocused();
  await page.keyboard.press('r');
  await expect(page.getByRole('menuitem', { name: 'Rename project…', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(projectMenu).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Rename project…', exact: true })).toBeFocused();
  await page.keyboard.press('e');
  await expect(page.getByRole('menuitem', { name: 'Export as JSON', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(projectMenu).not.toBeFocused();
  await projectMenu.click();
  await about.click();
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'About LinkYard', exact: true })).toBeVisible();
  await escapeDialog(page);
  await expect(about).toBeFocused();

  const linkMenu = page.getByRole('button', { name: 'Actions for Shared article', exact: true });
  await linkMenu.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Open in new tab', exact: true })).toBeFocused();
  await page.keyboard.press('m');
  await expect(page.getByRole('menuitem', { name: 'Move to project…', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  const target = page.getByRole('combobox', { name: 'Project', exact: true });
  await expect(target).toBeFocused();
  await target.selectOption({ label: 'Target' });
  await page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Already in Target. Choose another project.');
  await expect(target).toHaveAttribute('aria-invalid', 'true');
  await expect(target).toBeFocused();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true })).toBeEnabled();
  const beforeMove = await app.read();
  expect(beforeMove.links.filter((link) => link.projectId === beforeMove.projects[0].id)).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(linkMenu).toBeFocused();

  await linkMenu.click();
  await page.getByRole('menuitem', { name: 'Move to project…', exact: true }).click();
  await target.selectOption({ label: 'Empty' });
  await submitDialog(page, 'Move');
  await expect(page.locator('#empty-links')).toBeVisible();
  await page.getByRole('tab', { name: 'Empty 1', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Shared article', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Shared article', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete link', exact: true }).click();
  await expect(page.locator('#empty-links')).toBeVisible();
  expect((await app.read()).links).toHaveLength(1);
});

test('only project results scroll while the heading and adjacent collection actions stay fixed', async ({ page, app }) => {
  await app.load({ projects: [
    { name: 'Research', links: Array.from({ length: 40 }, (_, index) => ({
      url: `https://research.test/article/${index}`, title: `Research article ${index + 1}`,
    })) },
    { name: 'Archive' },
  ] });
  const results = page.getByRole('region', { name: 'Project links', exact: true });
  const fixedSelectors = ['.app-header', '.projects-bar', '.project-actions', '.search-field', '.list-summary', '.app-footer'];
  for (const [width, height] of [[260, 540], [360, 800], [1024, 600]]) {
    await page.setViewportSize({ width, height });
    await results.evaluate((node) => { node.scrollTop = 0; });
    const before = await Promise.all(fixedSelectors.map((selector) => page.locator(selector).boundingBox()));
    const add = await page.locator('#add-link').boundingBox();
    const collect = await page.locator('#collect-external-links').boundingBox();
    const menu = await page.locator('#project-menu').boundingBox();
    expect(collect.x).toBeGreaterThanOrEqual(add.x + add.width);
    expect(collect.x + collect.width).toBeLessThanOrEqual(menu.x);
    expect(collect.y).toBeLessThan(add.y + add.height);
    expect(collect.y + collect.height).toBeGreaterThan(add.y);
    const viewport = await results.boundingBox();
    const summary = await page.locator('.list-summary').boundingBox();
    expect(viewport.y).toBeGreaterThanOrEqual(summary.y + summary.height);
    expect(viewport.height).toBeGreaterThan(80);
    expect(viewport.y + viewport.height).toBeLessThanOrEqual(before.at(-1).y);
    await results.hover();
    await page.mouse.wheel(0, 700);
    await expect.poll(() => results.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    expect(await Promise.all(fixedSelectors.map((selector) => page.locator(selector).boundingBox()))).toEqual(before);
    expect(await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }))).toEqual({ x: 0, y: 0, overflow: false });
    if (width <= 360) await page.screenshot({ path: test.info().outputPath(`linkyard-fixed-controls-${width}.png`), fullPage: true });

    const lastLink = page.locator('#link-list a').last();
    await lastLink.focus();
    const lastBounds = await lastLink.boundingBox();
    expect(lastBounds.y).toBeGreaterThanOrEqual(viewport.y);
    expect(lastBounds.y + lastBounds.height).toBeLessThanOrEqual(viewport.y + viewport.height + 1);
    expect(await Promise.all(fixedSelectors.map((selector) => page.locator(selector).boundingBox()))).toEqual(before);
    await page.locator('.link-menu-button').last().click();
    const dropdown = await page.getByRole('menu').boundingBox();
    expect(dropdown.y).toBeGreaterThanOrEqual(0);
    expect(dropdown.y + dropdown.height).toBeLessThanOrEqual(height);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('tab', { name: 'Archive 0', exact: true }).click();
  await expect(page.locator('#empty-links')).toBeVisible();
  expect(await results.evaluate((node) => node.scrollTop)).toBe(0);
  await page.getByRole('tab', { name: 'Research 40', exact: true }).click();
  expect(await results.evaluate((node) => node.scrollTop)).toBe(0);
});

test('narrow and wide panels handle long content, local assets and stacked notifications', async ({ page, app }) => {
  const longName = 'A research project with a deliberately long name '.repeat(2).slice(0, 100);
  await app.load({ projects: [
    { name: longName, links: [{
      url: `https://${'long-domain-'.repeat(10)}example.test/article`,
      title: `A long article title ${'continuous-text'.repeat(18)}`,
      sourceUrl: `https://${'long-source-'.repeat(10)}example.test/reference`,
      sourceTitle: 'A long source title',
    }] },
    ...Array.from({ length: 6 }, (_, index) => ({ name: `Another project ${index + 1}` })),
  ] });
  for (const width of [260, 280, 360, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator('#project-panel')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New project', exact: true })).toHaveText('New project');
    await expect(page.getByRole('button', { name: 'Add link', exact: true })).toHaveText('Add link');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    for (const selector of ['#about-linkyard', '#new-project', '#project-menu', '#add-link', '.link-menu-button']) {
      const bounds = await page.locator(selector).boundingBox();
      expect(bounds.x, `${selector} stays within a ${width}px panel`).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    }
    const tabs = page.getByRole('tablist', { name: 'Projects' });
    const tabsBounds = await tabs.boundingBox();
    const newBounds = await page.locator('#new-project').boundingBox();
    expect(
      newBounds.x >= tabsBounds.x + tabsBounds.width || newBounds.y >= tabsBounds.y + tabsBounds.height,
      `Project tabs and New project do not overlap at ${width}px`,
    ).toBe(true);
    expect(await tabs.evaluate((element) => element.contains(document.getElementById('new-project')))).toBe(false);
    if (width <= 360) {
      expect(await tabs.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
      const newPosition = await page.locator('#new-project').boundingBox();
      await tabs.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
      expect(await page.locator('#new-project').boundingBox()).toEqual(newPosition);
      await page.locator('#new-project').click();
      await expect(page.getByRole('dialog', { name: 'New project', exact: true })).toBeVisible();
      await escapeDialog(page);
      await expect(page.locator('#new-project')).toBeFocused();
      await tabs.evaluate((element) => { element.scrollLeft = 0; });
    }
    for (const selector of ['#project-menu', '.link-menu-button']) {
      await page.locator(selector).focus();
      await page.keyboard.press('ArrowDown');
      const menu = await page.getByRole('menu').boundingBox();
      expect(menu.x, `${selector} menu fits at ${width}px`).toBeGreaterThanOrEqual(0);
      expect(menu.x + menu.width).toBeLessThanOrEqual(width + 1);
      expect(menu.y).toBeGreaterThanOrEqual(0);
      expect(menu.y + menu.height).toBeLessThanOrEqual(800);
      await expect(page.getByRole('menuitem').first()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator(selector)).toBeFocused();
    }
    const addBounds = await page.locator('#add-link').boundingBox();
    const searchBounds = await page.locator('#search').boundingBox();
    expect(searchBounds.y).toBeGreaterThan(addBounds.y + addBounds.height);
    await page.locator('#add-link').click();
    const dialog = await page.getByRole('dialog').boundingBox();
    expect(dialog.x).toBeGreaterThanOrEqual(0);
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(width + 1);
    await escapeDialog(page);
    await page.locator('#search').focus();
    if (width !== 280) await page.screenshot({ path: test.info().outputPath(`linkyard-oj-${width}.png`), fullPage: true });
  }
  await page.evaluate(() => {
    window.__linkyardTest.feedback('First capture complete');
    window.__linkyardTest.feedback('Second capture complete');
  });
  await expect(page.locator('.oj-toast')).toHaveCount(2);
  await expect(page.locator('.oj-toast').first()).toHaveAttribute('role', 'status');
  await expect(page.locator('.oj-toast').last()).toContainText('Second capture complete');
  await page.evaluate(() => document.fonts.ready);
  const assets = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  expect(assets.some((url) => url.endsWith('/comfortaa-latin-wght-normal.woff2'))).toBe(true);
  expect(assets.some((url) => url.endsWith('/jetbrains-mono-latin-wght-normal.woff2'))).toBe(true);
  expect(assets.some((url) => url.endsWith('/fontawesome/fa-solid-900.woff2'))).toBe(true);
  expect(assets.some((url) => url.endsWith('/icon-48.png'))).toBe(true);
  await page.locator('.oj-toast').first().getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.locator('.oj-toast')).toHaveCount(1);
  await page.locator('.oj-toast').getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.locator('.oj-toast-region')).toHaveCount(0);
});
