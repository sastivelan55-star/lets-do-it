import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
try {
  await page.goto('http://127.0.0.1:5191/');
  await page.getByRole('button', { name: /Explore Dashboard as Guest/ }).click({ timeout: 40000 });
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Tasks', exact: true }).click();
  const input = page.getByPlaceholder('Add a new task', { exact: false });
  await input.fill('Home compact check');
  await input.press('Enter');
  await expect(page.getByText('Home compact check', { exact: true }).first()).toBeVisible();
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Home', exact: true }).click();
  for (const width of [1366, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const menu = page.getByRole('button', { name: 'Actions for Home compact check' });
    await expect(menu).toBeVisible();
    await menu.click();
    await expect(page.getByText('Subtasks', { exact: true }).last()).toBeVisible();
    await expect(page.getByText('Focus', { exact: true }).last()).toBeVisible();
    await page.keyboard.press('Escape');
    const star = page.getByRole('button', { name: 'Star Home compact check' });
    await star.click();
    await expect(page.getByRole('button', { name: 'Unstar Home compact check' })).toBeVisible();
    await page.getByRole('button', { name: 'Unstar Home compact check' }).click();
    const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(dimensions[0]).toBeLessThanOrEqual(dimensions[1] + 2);
    console.log('Home menu, star and layout passed', width);
  }
  expect(errors).toEqual([]);
} finally { await browser.close(); }
