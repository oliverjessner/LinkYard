import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createProject, setActiveProject } from '../src/services/project-service.js';
import { addLink } from '../src/services/link-service.js';

const root = path.resolve(import.meta.dirname, '..');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const output = path.join(root, 'screenshots', manifest.version);
const now = new Date('2026-06-22T12:00:00Z');
const minutesAgo = (minutes) => new Date(now.getTime() - minutes * 60_000).toISOString();

function demoWorkspace() {
  let data = { projects: [], links: [], settings: {} };
  for (const name of ['Research', 'Reading']) {
    data = createProject(data, name, { id: name, now: minutesAgo(6000) }).workspace;
  }
  const examples = [
    ['Research', 'Our World in Data', 'https://ourworldindata.org/', 4],
    ['Research', 'World Bank Open Data', 'https://data.worldbank.org/', 18],
    ['Research', 'Eurostat', 'https://ec.europa.eu/eurostat', 60],
    ['Research', 'Open Data Österreich', 'https://www.data.gv.at/', 135],
    ['Research', 'Vienna in figures', 'https://www.wien.gv.at/statistik/', 1520],
    ['Reading', 'Data Journalism Handbook', 'https://datajournalism.com/read/handbook', 2900],
    ['Reading', 'Observable', 'https://observablehq.com/', 4200],
  ];
  for (const [project, title, url, minutes] of examples) {
    data = addLink(data, project, { title, url }, { now: minutesAgo(minutes) }).workspace;
  }
  return setActiveProject(data, 'Research');
}

// An empty userDataDir creates a disposable profile for this unpacked extension.
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  viewport: { width: 440, height: 880 },
  deviceScaleFactor: 2,
  locale: 'en-US',
  timezoneId: 'UTC',
  reducedMotion: 'reduce',
});

try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const url = new URL(worker.url());
  assert.equal(url.pathname, `/${manifest.background.service_worker}`);
  const panel = new URL(manifest.side_panel.default_path, `chrome-extension://${url.host}/`);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (request) => errors.push(request.url()));
  await page.clock.setFixedTime(now);
  await page.goto(panel.href);
  await mkdir(output, { recursive: true });

  async function capture(name) {
    await page.mouse.move(0, 0);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('#error-state')).toBeHidden();
    assert.deepEqual(errors, []);
    const file = path.join(output, `${name}.png`);
    await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
    console.info(path.relative(root, file));
  }

  await expect(page.locator('#welcome')).toBeVisible();
  await capture('welcome');
  await worker.evaluate((workspace) => chrome.storage.local.set(workspace), demoWorkspace());
  const links = page.locator('#link-list > li');
  await expect(links).toHaveCount(5);
  await expect(links.last()).toBeInViewport({ ratio: 1 });
  await capture('project');
  await page.locator('#search').fill('data');
  await expect(links).toHaveCount(3);
  await capture('search');
  await page.locator('#search').clear();
  await expect(links).toHaveCount(5);
  await page.locator('#project-menu').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await capture('project-actions');
  await page.keyboard.press('Escape');
  await page.locator('#about-linkyard').click();
  await expect(page.getByRole('dialog', { name: 'About LinkYard' })).toBeVisible();
  await capture('about');
  await page.getByText('Light mode', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-oj-theme', 'light');
  await capture('about-light');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.reload();
  await expect(links).toHaveCount(5);
  await expect(page.locator('html')).toHaveAttribute('data-oj-theme', 'light');
  await capture('project-light');
} finally {
  await context.close();
}
