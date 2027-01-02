import { chromium, expect } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ serviceWorkers: 'block' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto('http://127.0.0.1:5191/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Explore Dashboard as Guest/ }).click({ timeout: 40000 });
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Tasks', exact: true }).click();
  const input = page.getByPlaceholder('Add a new task', { exact: false });
  await input.fill('Compact verification task');
  await input.press('Enter');
  const title = page.getByText('Compact verification task', { exact: true }).first();
  await expect(title).toBeVisible();
  const card = title.locator('xpath=../..');
  for (const width of [320, 375, 430, 768, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(title).toBeVisible();
    const bounds = await card.evaluate(el => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, width: innerWidth, scroll: document.documentElement.scrollWidth }));
    if (bounds.left < -2 || bounds.right > bounds.width + 2 || bounds.scroll > bounds.width + 2) throw Error(JSON.stringify({ width, bounds }));
    console.log('Task card fits', width);
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await title.click();
  await expect(page.getByRole('button', { name: 'Edit task', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit task', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Move to Recycle Bin' })).toBeVisible();
  await page.keyboard.press('Escape');
  await card.getByTitle('Mark complete', { exact: true }).click();
  await expect(title).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Home', exact: true }).click();
  for (const width of [375, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    const scroll = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
    if (scroll.scroll > scroll.width + 2) throw Error(JSON.stringify(scroll));
    console.log('Home page fits', width);
  }
  expect(errors).toEqual([]);
  console.log('Expand and edit passed');
} finally {
  await browser.close();
}
