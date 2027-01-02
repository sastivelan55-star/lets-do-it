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
  const actions = page.getByRole('button', { name: 'Mission list actions' });
  await actions.click();
  await page.getByText('+ Routine', { exact: true }).click();
  await page.getByPlaceholder('e.g., Morning Workout / DSA Practice').fill('wake up');
  await page.locator('input[type=time]:visible').fill('04:01');
  await page.getByRole('button', { name: 'Add Routine', exact: true }).click();
  const row = page.locator('.mission-row').filter({ hasText: 'wake up' });
  await expect(row.locator('.mission-time')).toHaveText(/Today, 4:01 AM/);
  for (const width of [1366, 1100, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => row.evaluate(el => {
      const [check, title, menu, star, time, repeat] = [...el.children].map(c => c.getBoundingClientRect());
      const icons = [...el.querySelectorAll('.mission-time svg')];
      return [title, menu, star].every(box => Math.abs(box.top - check.top) < 2)
        && menu.left >= title.right && star.left >= menu.right
        && Math.abs(time.left - title.left) < 2 && time.top >= title.bottom
        && repeat.top >= time.bottom && Math.abs(repeat.left - title.left) < 2
        && icons.length === 1 && icons.every(icon => Math.abs(icon.getBoundingClientRect().top + 7.5 - time.top - time.height / 2) < 2)
        && el.scrollWidth <= el.clientWidth + 1;
    })).toBe(true);
    await row.locator('.mission-time').click();
    await expect(page.getByRole('dialog', { name: 'Set Schedule Time' })).toBeVisible();
    await page.getByLabel('Close time picker').click();
    await row.getByLabel('Edit repeat for wake up').click();
    const dialog = page.getByRole('dialog', { name: 'Repeats every' });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await dialog.getByLabel('Repeat interval').fill('2');
    await dialog.getByText('Cancel').click();
    await expect(row.locator('.mission-repeat')).toContainText('Daily');
    await expect(page.locator('.mission-options')).toBeHidden();
    await actions.click();
    const options = page.locator('.mission-options');
    await expect(options.getByText('AI Focus')).toBeVisible();
    await expect(options.getByText('Recycle Bin')).toBeVisible();
    await options.locator('select').selectOption('title_asc');
    await expect(page.locator('.mission-name').first()).toHaveText('Home compact check');
    await actions.click();
    await page.keyboard.press('Escape');
    await expect(options).toBeHidden();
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
  await row.getByLabel('Edit repeat for wake up').click();
  await page.getByLabel('Repeat interval').fill('2');
  await page.getByLabel('Repeat unit').selectOption('week');
  await page.getByLabel('Repeat time').fill('23:30');
  await page.getByRole('radio', { name: 'After' }).check();
  await page.getByLabel('Occurrences').fill('4');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(row.locator('.mission-repeat')).toContainText('Every 2 weeks, 11:30 PM');
  await row.getByLabel('Edit repeat for wake up').click();
  await expect(page.getByLabel('Occurrences')).toHaveValue('4');
  await page.keyboard.press('Escape');
  await row.getByLabel('Remove repeat for wake up').click();
  await expect(row.locator('.mission-repeat')).toHaveCount(0);
  await expect(row.locator('.mission-time')).toContainText('11:30 PM');
  await row.getByLabel('Actions for wake up').click();
  await page.getByText('Repeat', { exact: true }).last().click();
  await page.getByRole('radio', { name: 'On', exact: true }).check();
  await expect(page.getByLabel('End date', { exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(row.locator('.mission-repeat')).toContainText('Daily');
  expect(errors).toEqual([]);
} finally { await browser.close(); }
