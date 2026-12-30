import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ serviceWorkers: 'block' });
let page = await ctx.newPage();
const errors = [];
const setup = () => {
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
};
setup();
const site = process.env.EVENTS_TEST_URL || 'http://127.0.0.1:5191/events';
const root = () => page.locator('.ev-shell');
const click = (name) => root().getByRole('button', { name, exact: true }).first().click();
const field = (name) => root().getByLabel(name, { exact: true }).first();
const show = (label) => root().getByText(label, { exact: true }).first().click();
const login = async () => {
  await page.goto(site);
  const guest = page.getByRole('button', { name: /Explore Dashboard as Guest/ });
  await guest.or(root()).first().waitFor({ timeout: 40000 });
  if (await guest.isVisible()) await guest.click();
  await click('Add event');
};
const name = () => field('Event name *');
const upload = (buffer, mimeType, filename) =>
  field('Choose poster').setInputFiles({ buffer, mimeType, name: filename });
const file = async (type, blank = false) =>
  Buffer.from(
    await page.evaluate(
      ([type, blank]) => {
        const c = document.createElement('canvas');
        c.width = 1350;
        c.height = 680;
        const g = c.getContext('2d');
        g.fillStyle = 'white';
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = 'black';
        g.font = 'bold 64px Arial';
        if (!blank) {
          g.fillText('Event: Robotics Workshop', 65, 130);
          g.fillText('Event date: 2028-06-24', 65, 310);
          g.fillText('Venue: Chennai', 65, 500);
        }
        return c.toDataURL(type).split(',')[1];
      },
      [type, blank],
    ),
    'base64',
  );
async function fit() {
  for (const width of [
    320, 360, 375, 390, 412, 430, 768, 820, 1024, 1280, 1366, 1440, 1536, 1920,
  ]) {
    await page.setViewportSize({ width, height: 870 });
    await page.waitForTimeout(80);
    const bad = await root().evaluate((el) =>
      [el, ...el.querySelectorAll('.ev-panel,button,label,.ev-save,.cap-fields,fieldset,.cap-grid')]
        .filter(
          (n) =>
            n.clientWidth &&
            (n.scrollWidth > n.clientWidth + 3 || n.getBoundingClientRect().right > innerWidth + 2),
        )
        .map((n) => [n.className, n.textContent.slice(0, 20), n.scrollWidth, n.clientWidth]),
    );
    if (bad.length) throw Error(JSON.stringify({ width, bad: bad.slice(0, 4) }));
  }
  console.log('14 responsive sizes passed');
}
try {
  await login();
  await upload(Buffer.from('invalid'), 'image/png', 'broken.png');
  await expect(root().getByText(/Unsupported or damaged/)).toBeVisible();
  await click('Poster or PDF');
  for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
    const filename = 'poster.' + type.split('/')[1];
    await upload(await file(type), type, filename);
    await expect(root().getByText(filename, { exact: true })).toBeVisible();
    if (type === 'image/png') {
      await click('Zoom in');
      await click('Zoom out');
      await click('Rotate');
      await click('Full screen');
      await click('Close preview');
      await page.reload();
      await expect(root().locator('.cap-source > .cap-preview img')).toBeVisible();
      for (let i = 0; i < 3; i++) await click('Rotate');
      await fit();
    }
    await click('Extract details');
    await expect(root().getByText('Ready for review.')).toBeVisible({ timeout: 75000 });
    await expect(name()).toHaveValue(/Robotics/i);
    console.log(type, 'real OCR passed');
  }
  await click('Remove');
  await upload(await file('image/png', true), 'image/png', 'blank.png');
  await click('Extract details');
  await expect(root().getByText(/No readable text/)).toBeVisible({ timeout: 40000 });
  await click('Remove');
  const doc = await ctx.newPage();
  await doc.setContent(
    '<h1>Event: Paper Conference</h1><div style="break-before:page">Venue: Chennai</div>',
  );
  const pdf = await doc.pdf();
  await doc.close();
  await upload(pdf, 'application/pdf', 'guide.pdf');
  await click('Next');
  await click('Previous');
  await click('Extract details');
  await expect(name()).toHaveValue('Paper Conference');
  console.log('PDF, replacement, reload, damaged file and empty OCR passed');
  await click('Remove');
  await click('Paste link');
  await field('Public HTTPS address').fill('not-a-url');
  await click('Import event');
  await expect(root().getByText('Use a public HTTPS link.')).toBeVisible();
  await click('Clear');
  await field('Public HTTPS address').fill('https://www.python.org/events/');
  await ctx.setOffline(true);
  await click('Import event');
  await expect(root().getByRole('button', { name: 'Retry' })).toBeVisible();
  await ctx.setOffline(false);
  await expect(field('Public HTTPS address')).toHaveValue('https://www.python.org/events/');
  await click('Retry');
  await expect(root().getByRole('button', { name: 'Cancel import' })).toHaveCount(0, {
    timeout: 18000,
  });
  console.log(
    'Public import:',
    await root()
      .locator('.cap-source')
      .innerText()
      .then((t) => t.slice(0, 170)),
  );
  if (process.env.CHECK_LINK)
    await expect(root().locator('.cap-source')).toContainText(/Ready for review|Select one event/);
  await click('Paste text');
  await field('Paste an announcement').fill(
    '📢 நிகழ்ச்சி: அறிவியல் விழா\nதேதி: 04/05/2028\nஇடம்: மதுரை\nRegistration deadline: 2028-04-01 11:30 AM',
  );
  await click('Extract details');
  await expect(name()).toHaveValue('அறிவியல் விழா');
  await click('Confirm Event date');
  await field('Event date').fill('2028-05-04');
  await name().fill('தமிழ் ' + 'Development'.repeat(14));
  await click('More details');
  await show('Team');
  await field('Team name').fill('Research');
  await root().getByLabel('Team members').first().fill('QA');
  await fit();
  await click('Cancel');
  await click('Continue editing');
  await click('My events');
  await click('Save draft');
  await page.close();
  page = await ctx.newPage();
  setup();
  await login();
  await expect(name()).toHaveValue(/தமிழ்/);
  await name().fill('Science symposium');
  await click('Save event');
  await click('Add event');
  await click('Enter manually');
  await name().fill('Science symposium');
  await click('Save event');
  await expect(root().getByText('This event may already be in your workspace.')).toBeVisible();
  await click('Save as separate event');
  await click('Add event');
  await click('Enter manually');
  await click('More details');
  await show('Team');
  await root().getByLabel('Reuse saved members').selectOption('QA');
  await expect(root().getByLabel('Team members').first()).toHaveValue('QA');
  await show('Participation profile');
  await field('Full name').fill('Local Test');
  await field('Profile passphrase').fill('local test run only');
  await click('Save profile');
  await expect(root().getByText('Encrypted profile saved on this device.')).toBeVisible();
  await page.reload();
  await show('Participation profile');
  await field('Profile passphrase').fill('local test run only');
  await click('Unlock profile');
  await expect(field('Full name')).toHaveValue('Local Test');
  await click('Cancel');
  await click('Discard changes');
  await click('Add event');
  await click('Paste text');
  await field('Paste an announcement').fill(
    'Event: One\nDate: 2028-08-04\nEvent: Two\nDate: 2028-08-05',
  );
  await click('Extract details');
  await root()
    .getByRole('button', { name: /Event: Two/ })
    .click();
  await expect(name()).toHaveValue('Two');
  await expect(field('Event date')).toHaveValue('2028-08-05');
  await click('Poster or PDF');
  await upload(await file('image/png'), 'image/png', 'last.png');
  await root().getByText('last.png', { exact: true }).waitFor();
  await click('Extract details');
  await name().fill('Manual fix');
  await expect(root().getByText('Ready for review.')).toBeVisible({ timeout: 45000 });
  await expect(name()).toHaveValue('Manual fix');
  await click('Save event');
  await page.close();
  page = await ctx.newPage();
  setup();
  await page.goto(site);
  const guest = page.getByRole('button', { name: /Explore Dashboard as Guest/ });
  await guest.or(root()).first().waitFor({ timeout: 40000 });
  if (await guest.isVisible()) await guest.click();
  await click('All events');
  await expect(root().getByText('Manual fix', { exact: true })).toBeVisible();
  console.log(
    'Multiple events, late OCR edit protection, saved event reopen and profile encryption passed',
  );
  await click('Add event');
  await click('Enter manually');
  await name().fill('Manual fix');
  await field('Location').fill('Test auditorium');
  await click('Save event');
  await click('Update existing event');
  await expect(root().getByText('Manual fix', { exact: true })).toHaveCount(1);
  await root().getByText('Manual fix', { exact: true }).click();
  await expect(root().getByText('Test auditorium',{exact:true})).toHaveCount(1);
  await click('My events');
  await click('Add event');
  await name().fill('Manual fix');
  await click('Save event');
  await click('Open existing event');
  await expect(root().getByText('Test auditorium',{exact:true})).toHaveCount(1);
  console.log('Duplicate update and open passed');
  expect(errors).toEqual([]);
  console.log(
    'Mixed text, ambiguous dates, separate save, duplicate warning, offline recovery, profile team reuse and draft reopen passed',
  );
} catch (e) {
  console.log(
    errors,
    (
      await root()
        .innerText({ timeout: 1000 })
        .catch(() => '')
    ).slice(0, 560),
  );
  throw e;
} finally {
  await browser.close();
}
