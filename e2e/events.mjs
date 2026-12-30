import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1366, height: 825 }, serviceWorkers: 'block' });
const site = process.env.EVENTS_TEST_URL || 'http://127.0.0.1:5191';
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(10000);
const area = page.locator('.ev-shell');
const button = (name, root = area) => root.getByRole('button', { name, exact: true });
const click = (name, root) => button(name, root).first().click();
const field = (name) => area.getByLabel(name).first();
const nav = page.getByRole('navigation', { name: 'Primary navigation' });
const widths = [320, 360, 375, 390, 412, 430, 768, 820, 1024, 1280, 1366, 1440, 1536, 1920];
async function fit(tag) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 820 ? 440 : 850 });
    await page.waitForTimeout(75);
    const bad = await area.evaluate((el) => {
      const clipped = [
        el,
        ...el.querySelectorAll(
          '.ev-panel,.ev-head,.ev-item,.ev-line,button,strong,.ev-tabs,.ev-calendar,.ev-fields,.ev-save',
        ),
      ]
        .filter(
          (n) =>
            n.clientWidth > 0 &&
            (n.scrollWidth > n.clientWidth + 2 ||
              n.getBoundingClientRect().right > innerWidth + 2 ||
              n.getBoundingClientRect().left < -2),
        )
        .map((n) => [n.className, n.scrollWidth, n.clientWidth, n.textContent.slice(0, 25)]);
      return clipped.slice(0, 3);
    });
    if (bad.length) throw Error(JSON.stringify({ tag, width, bad }));
  }
  console.log(tag, widths.length, 'widths passed');
}
try {
  await page.goto(site, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Explore Dashboard as Guest/ }).click({ timeout: 40000 });

  await click('Projects', nav);
  await page.getByRole('button', { name: 'New Project', exact: true }).first().click();
  await page.getByPlaceholder(/Distributed Cache/).fill('Orbit E2E project');
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await click('Events', nav);
  await expect(area.getByRole('heading', { name: 'My events' })).toBeVisible();
  await expect(area.getByText("You're all caught up.")).toBeVisible();
  await click('Add event');
  const name = 'தமிழ் தொழில்நுட்ப போட்டி ' + 'Developer'.repeat(16);
  await field('Event name *').fill(name);
  await page.reload();
  await expect(field('Event name *')).toHaveValue(name);
  await field('Link existing project').selectOption({ label: 'Orbit E2E project' });
  await field('Stage').selectOption('Preparing');
  await click('More details');
  await area.getByText('Event information', { exact: true }).click();
  await field('Event type').selectOption('Hackathon');
  await field('Organizer').fill('College'.repeat(34));
  await field('Event mode').selectOption('Hybrid');
  await click('Add milestone');
  await field('Milestone type').selectOption('PPT');
  await field('File required').check();
  const d = new Date(Date.now() + 3600000);
  const date = new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await area.getByLabel('Deadline',{exact:true}).fill(date);
  await click('Add waiting item');
  await field('Waiting item').fill('Team confirmation');
  await field('Responsible person or organization').fill('Mentor');
  await field('Follow-up date').fill(date.slice(0, 10));
  await fit('editor');
  await click('Save event');
  await expect(area.getByText(name, { exact: true })).toBeVisible();
  await click('Orbit E2E project');
  await expect(page.getByText('Orbit E2E project', { exact: true }).first()).toBeVisible();
  await page.goBack();
  await click('Overview');
  await fit('dashboard');
  await click('Upload PPT');
  await expect(field('Milestone type')).toHaveValue('PPT');
  await field('Event name *').fill('Orbit challenge');
  await click('Save event');
  await click('Calendar');
  await click('Next period');
  await click('Previous period');
  await click('Today');
  await click('Week');
  await click('Agenda');
  await click('Month');
  await fit('calendar');
  await field('Calendar event type').selectOption('Hackathon');
  await area.locator('.ev-calendar button').nth(10).click();
  await click('Add on this date');
  await expect(field('Event date')).not.toHaveValue('');
  await click('Cancel');
  if(await button('Discard changes').isVisible()) await click('Discard changes');
  await click('All events');
  await click('Grid view');
  await click('Search events');
  const search = area.getByRole('searchbox');
  await search.fill('no match here');
  await expect(area.getByText(/No matching events/)).toBeVisible();
  await click('Clear filters');
  await click('Filter and sort');
  await field('Mode').selectOption('Hybrid');
  await field('Sort by').selectOption('Event name');
  await page.reload();
  await expect(button('Grid view')).toHaveAttribute('aria-pressed', 'true');
  await click('List view');
  await click('Clear filters');
  await click('Actions for Orbit challenge');
  await click('Duplicate');
  await click('Save event');
  await click('Actions for Orbit challenge');
  await click('Archive', area.locator('.ev-options'));
  await click('Archive');
  await click('Actions for Orbit challenge');
  const [download]=await Promise.all([page.waitForEvent('download'),click('Export')]);
  expect(download.suggestedFilename()).toMatch(/orbit-event-.*json/);
  await click('Restore');
  await click('All events');
  await click('Actions for Orbit challenge (copy)');
  await click('Delete');
  await click('Delete event');
  await click('Undo');
  await click('Overview');
  await area.locator('.ev-wait .ev-row').first().click();
  await field('Response status').selectOption('Received');
  await click('Save event');
  await expect(area.getByText('No pending responses.')).toBeVisible();
  await click('All events');
  await area.locator('.ev-item .ev-row').first().click();
  await page.goBack();
  await expect(button('Grid view')).toBeVisible();
  await page.goForward();
  await expect(area.getByRole('navigation',{name:'Event sections'})).toBeVisible();
  await click('Home', nav);
  await page.goBack();
  await expect(area.getByRole('navigation',{name:'Event sections'})).toBeVisible();
  await click('My events');
  await click('Overview');
  await page.setViewportSize({ width: 1366, height: 900 });
  if (process.env.EVENTS_SCREENSHOT) await page.screenshot({ path: process.env.EVENTS_SCREENSHOT });

  await click('Notification Center',page);
  await page.getByRole('button',{name:/PPT.*File missing.*Orbit challenge/}).first().click();
  await expect(field('Milestone type')).toHaveValue('PPT');
  await click('My events');
  await click('Add waiting item');
  await field('Choose an event').selectOption({index:1});
  await area.getByLabel('Waiting item').last().fill('Certificate release');
  await click('Save event');
  await expect(area.getByText('Certificate release',{exact:true})).toBeVisible();
  await page.setViewportSize({ width: 375, height: 760 });
  await click('More destinations', page);
  await click('Events', page.getByRole('dialog', { name: 'More navigation' }));
  await expect(area.getByText('My events')).toBeVisible();
  console.log('Project linking and mobile More navigation passed');
  expect(errors).toEqual([]);
  console.log(
    'Guest CRUD, tabs, calendar, draft, filters, archive, restore, delete, undo, reminders and history passed',
  );
} catch (error) {
  console.log(
    'UI error',
    errors,
    page.url(),
    (await area.innerText({ timeout: 1000 }).catch(() => '')).slice(0, 190),
  );
  if (process.env.EVENTS_SCREENSHOT) await page.screenshot({ path: process.env.EVENTS_SCREENSHOT });
  throw error;
} finally {
  await browser.close();
}
