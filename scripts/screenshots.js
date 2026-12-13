import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { createProject, setActiveProject } from '../src/services/project-service.js';
import { addLink } from '../src/services/link-service.js';

const root = path.resolve(import.meta.dirname, '..');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const output = path.join(root, 'screenshots');
const now = new Date('2026-12-10T12:00:00Z');
const minutesAgo = (minutes) => new Date(now.getTime() - minutes * 60_000).toISOString();

function demoWorkspace() {
  let data = { projects: [], links: [], settings: {} };
  for (const name of ['Housing', 'Interview']) {
    data = createProject(data, name, { id: name, now: minutesAgo(6000) }).workspace;
  }
  const examples = [
    ['Housing', 'Austrian rents, Q2 2026', 'https://www.statistik.at/fileadmin/announcement/2026/09/20260908Wohnen2026Q2EN.pdf', 4],
    ['Housing', 'Vienna in Figures', 'https://www.wien.gv.at/en/administration/statistics-vienna-in-figures', 18],
    ['Housing', 'Housing costs in Austria', 'https://www.statistik.at/en/statistics/population-and-society/housing/housing-costs', 60],
    ['Housing', 'Eurostat housing dashboard', 'https://ec.europa.eu/eurostat/cache/dashboard/housing/', 135],
    ['Housing', 'OECD Affordable Housing Database', 'https://www.oecd.org/en/data/datasets/oecd-affordable-housing-database.html', 1520],
    ['Interview', 'Vienna in Figures', 'https://www.wien.gv.at/en/administration/statistics-vienna-in-figures', 2900],
    ['Interview', 'Benchmark rents', 'https://www.statistik.at/en/statistics/population-and-society/housing/benchmark-rent-and-category-rent.html', 4200],
  ];
  for (const [project, title, url, minutes] of examples) {
    data = addLink(data, project, { title, url }, { now: minutesAgo(minutes) }).workspace;
  }
  return setActiveProject(data, 'Housing');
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
  await page.locator('#project-menu').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('c');
  await expect(page.getByRole('menuitem', { name: 'Copy all links' })).toBeFocused();
  await capture('project-actions');
  await page.keyboard.press('Escape');
  await page.locator('#search').fill('Austria');
  await expect(links).toHaveCount(2);
  await capture('search');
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

  // Render the captions with the same panel captures used in the README.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(pathToFileURL(path.join(root, 'scripts/store-screenshots.html')).href);
  await page.evaluate(() => document.fonts.ready);
  await mkdir(path.join(output, 'store'), { recursive: true });
  async function captureStoreImage(name, width, height) {
    const slide = page.locator(`#${name}`);
    const file = path.join(output, 'store', `${name}.png`);
    const png = await slide.screenshot({ path: file, scale: 'css' });
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
    assert.equal(png[25], 2, 'Store images must be RGB without alpha');
    console.info(path.relative(root, file));
  }

  for (const name of ['project', 'search', 'copy']) {
    const slide = page.locator(`#${name}`);
    const panelImage = slide.locator('img');
    await panelImage.evaluate((image) => image.decode());
    const panelBounds = await panelImage.boundingBox();
    for (const text of await slide.locator('h1, p').all()) {
      const bounds = await text.boundingBox();
      assert.ok(bounds.x + bounds.width <= panelBounds.x, `${name} copy overlaps the panel`);
    }
    await captureStoreImage(name, 1280, 800);
  }
  await page.setViewportSize({ width: 1400, height: 560 });
  await page.goto(pathToFileURL(path.join(root, 'scripts/store-marquee.html')).href);
  await captureStoreImage('marquee', 1400, 560);
  assert.deepEqual(errors, []);
} finally {
  await context.close();
}
