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
      const [check, title, menu, star, time] = [...el.children].map(c => c.getBoundingClientRect());
      const icons = [...el.querySelectorAll('.mission-time svg')];
      const panel = getComputedStyle(el.closest('.mission-panel'));
      const available = parseFloat(panel.width) - parseFloat(panel.paddingLeft) - parseFloat(panel.paddingRight)
        - parseFloat(panel.borderLeftWidth) - parseFloat(panel.borderRightWidth);
      const inline = available >= 30 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      if ((innerWidth >= 1100 && !inline) || (innerWidth <= 375 && inline)) return false;
      return [title, menu, star].every(box => Math.abs(box.top - check.top) < 2)
        && menu.left >= title.right && star.left >= menu.right
        && (inline
          ? time.left >= title.right && time.right <= menu.left
            && Math.abs(time.top + time.height / 2 - menu.top - menu.height / 2) < 2
          : Math.abs(time.left - title.left) < 2 && time.top >= title.bottom)
        && icons.length === 1 && icons.every(icon => Math.abs(icon.getBoundingClientRect().top + 7.5 - time.top - time.height / 2) < 2)
        && el.scrollWidth <= el.clientWidth + 1;
    })).toBe(true);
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
  expect(errors).toEqual([]);
} finally { await browser.close(); }
