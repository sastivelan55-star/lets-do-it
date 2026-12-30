import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ serviceWorkers: 'block' });
let page = await ctx.newPage();
const errors = [];
const network = [];
page.on('response', (res) => {
  if (res.status() >= 400)
    network.push(res.status() + ' ' + new URL(res.url()).pathname.slice(0, 60));
});
page.on('requestfailed', (req) => {
  if (!req.failure()?.errorText.includes('ABORTED')) network.push(req.failure()?.errorText);
});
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
import { ZipWriter, Uint8ArrayWriter, TextReader, Uint8ArrayReader } from '@zip.js/zip.js';
page.on('dialog', (d) => d.accept(d.defaultValue()));
const button = (name, r = root()) => r.getByRole('button', { name, exact: true }).first();
const section = (title) => root().locator('section').filter({ hasText: title }).first();
const widths = [320, 360, 375, 390, 412, 430, 768, 820, 1024, 1280, 1366, 1440, 1536, 1920];
const fit = async () => {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 820 ? 410 : 820 });
    await page.waitForTimeout(55);
    const bad = await root().evaluate((el) =>
      [el, ...el.querySelectorAll('button,.ev-panel,.ws-row,.ws-file,label')]
        .filter(
          (n) =>
            n.checkVisibility() &&
            n.clientWidth &&
            !n.closest('.cap-tabs') &&
            (n.scrollWidth > n.clientWidth + 3 || n.getBoundingClientRect().right > innerWidth + 4),
        )
        .map((n) => [
          n.tagName,
          n.className,
          n.clientWidth,
          n.scrollWidth,
          n.getBoundingClientRect().right,
          n.textContent.slice(0, 24),
        ]),
    );
    if (bad.length) throw Error(JSON.stringify({ width, bad: bad.slice(0, 3) }));
  }
};
const deck = async (n) => {
  const z = new ZipWriter(new Uint8ArrayWriter());
  const put = (key, v) => z.add(key, new TextReader(v));
  await put(
    'ppt/presentation.xml',
    '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldIdLst>' +
      Array.from({ length: n }, (_, i) => '<p:sldId id="' + (256 + i) + '"/>').join('') +
      '</p:sldIdLst></p:presentation>',
  );
  for (let i = 1; i <= n; i++)
    await put('ppt/slides/slide' + i + '.xml', '<sld>Test slide ' + i + '</sld>');
  await z.add('docProps/thumbnail.png', new Uint8ArrayReader(await file('image/png')));
  return Buffer.from(await z.close());
};
const attach = async (label, filename, buffer, mimeType = 'application/octet-stream') => {
  const input = field('Upload ' + label);
  const slot = input.locator('..');
  await input.setInputFiles({ name: filename, buffer, mimeType });
  await expect(slot.getByText('Version saved.', { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(slot).toContainText(filename);
};
const add = async (kind) => {
  await field('Requirement type').selectOption(kind);
  await click('Add requirement');
};
try {
  await login();
  await upload(await file('image/png'), 'image/png', 'poster.png');
  await click('Extract details');
  await expect(name()).toHaveValue(/Robotics/i, { timeout: 60000 });
  await field('Registration deadline').fill('2028-06-18');
  const project = root().getByLabel('Link existing project').first();
  await project.selectOption({ index: 1 });
  const projectID = await project.inputValue();
  const projectName = await project.locator('option:checked').innerText();
  const title = 'தமிழ் ' + 'Robotics'.repeat(14);
  await name().fill(title);
  await click('Save event');
  await show(title);
  const base = page.url();
  await click('Team');
  await show('Add member');
  await field('Name *').fill('Reviewer');
  await click('Save member');
  await click('Confirm member');
  await click('Submissions');
  await click('Add round');
  await add('Pitch deck');
  const long = 'தமிழ்-' + 'pitch'.repeat(19) + '.pptx';
  await attach('PPT', long, await deck(2));
  await attach('PPT', 'revision.pptx', await deck(3));
  await show('Version history (2)');
  await click('Restore v1');
  await expect(
    root()
      .getByText(/v1 .*2 slides/)
      .first(),
  ).toBeVisible();
  await click('Mark final');
  await field('Submission link *').fill('https://example.org/');
  await click('Add submission link');
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    root()
      .getByRole('link', { name: /Open submission portal/ })
      .click(),
  ]);
  await popup.close();
  await button('Open Nova', page).click();
  await page.getByLabel('Event assistant').selectOption('What am I missing?');
  await expect(page.getByRole('log')).toContainText('Local checks only');
  await page.getByTitle('Minimize', { exact: true }).click();
  await click('View');
  await click('Close');
  const [download] = await Promise.all([page.waitForEvent('download'), click('Download')]);
  expect(download.suggestedFilename()).toContain('.pptx');
  const pdfPage = await ctx.newPage();
  await pdfPage.setContent('First<section style="break-before:page">Next</section>');
  const pdf = await pdfPage.pdf();
  await pdfPage.close();
  await attach('PDF preview', 'backup.pdf', pdf, 'application/pdf');
  await button('View', root().locator('.ws-file').filter({ hasText: 'backup.pdf' })).click();
  await click('Next');
  await click('Previous');
  await click('Zoom in');
  await click('Close');
  console.log('Poster, project, PPTX count, versions, restore, download and PDF viewer passed');
  await add('Demo video');
  const row = root().locator('.ws-row').filter({ hasText: 'Demo video' });
  await row.locator('summary').click();
  await row.getByLabel('Assigned member').selectOption({ index: 1 });
  await button('Save requirement', row).click();
  await expect(root().locator('.ws-summary')).toContainText('Missing');
  await fit();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
  await expect(root().locator('.ws-summary')).toBeVisible();
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
  await cdp.detach();
  await click('My events');
  await click('Overview');
  await expect(root().locator('.ev-wait')).toContainText('Reviewer');
  await root().locator('.ev-wait .ev-row').first().click();
  await click('Mark received');
  const movie = Buffer.from(
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      const g = c.getContext('2d');
      const r = new MediaRecorder(c.captureStream(10), { mimeType: 'video/webm' });
      return new Promise((ok) => {
        r.ondataavailable = async (ev) => ok([...new Uint8Array(await ev.data.arrayBuffer())]);
        r.start();
        g.fillRect(1, 1, 30, 30);
        setTimeout(() => r.stop(), 500);
      });
    }),
  );
  await attach('video', 'film.webm', movie, 'video/webm');
  await expect(root().locator('.ws-summary')).toContainText('checks passed');
  await attach('Submission proof', 'receipt.pdf', pdf, 'application/pdf');
  await field('Submission ID').fill('QA-01');
  await click('Save confirmation');
  await click('Mark manually submitted');
  await root()
    .locator('summary')
    .filter({ hasText: /Submitted ·/ })
    .click();
  await expect(root().getByText('QA-01')).toBeVisible();
  await click(projectName);
  const card = page
    .locator('.card')
    .filter({ has: page.getByRole('heading', { name: projectName, exact: true }) })
    .last();
  await card.getByTitle('Edit Project').click();
  const titleInput = page
    .locator('label')
    .filter({ hasText: 'Project Name' })
    .locator('..')
    .locator('input')
    .first();
  await titleInput.fill('Renamed guest project');
  await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Renamed guest project', exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(root().getByText('Renamed guest project', { exact: true })).toBeVisible();
  await expect(root().getByText('QA-01')).toHaveCount(1);
  await expect(root().locator('details').filter({ hasText: 'QA-01' })).toContainText(long);
  console.log('Snapshot preserved across real guest project edit');
  await click('Event kit');
  await root()
    .getByRole('checkbox', { name: /General · PPT/ })
    .check();
  await click('Make available offline');
  await expect(root().getByText('Available offline.', { exact: false }).first()).toBeVisible();
  await ctx.setOffline(true);
  await click('Open presentation mode');
  await button('View', root().locator('dialog[open]')).click();
  await expect(root().locator('dialog[open] img').first()).toBeVisible();
  await click('Close');
  await click('Close presentation');
  await ctx.setOffline(false);
  await Promise.all([page.waitForEvent('download'), click('Download Event Kit as ZIP')]);
  await root().getByLabel('Laptop').check();
  console.log('Team assignment, waiting, video, confirmation, offline, ZIP and packing passed');
  await click('Outcome');
  await root().locator('select[name=outcome]').selectOption('Winner');
  await click('Save outcome');
  await attach('Certificate', 'award.pdf', pdf, 'application/pdf');
  await click('Archive event');
  await page.reload();
  await click('Restore event');
  await expect(
    root()
      .getByText(/award.pdf/)
      .first(),
  ).toBeVisible();
  await click('My events');
  await click('Add event');
  await name().fill('Second');
  await root().getByLabel('Link existing project').selectOption(projectID);
  await click('Save event');
  await show('Second');
  await click('Submissions');
  await click('Add round');
  await add('Pitch deck');
  await attach('PPT', 'separate.pptx', await deck(1));
  await expect(root()).not.toContainText('revision.pptx');
  await page.goto(base + '/submissions');
  await expect(root()).toContainText('revision.pptx');
  await expect(root()).not.toContainText('separate.pptx');
  await add('Custom text');
  const removable = root().locator('.ws-row').last();
  await removable.locator('summary').click();
  await button('Move up', removable).click();
  const moved = root().locator('.ws-row').filter({ hasText: 'Custom text' }).first();
  if (!(await button('Remove requirement', moved).isVisible()))
    await moved.locator('summary').click();
  await button('Remove requirement', moved).click();
  await expect(root().locator('.ws-row')).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 840 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '130%'));
  await fit();
  console.log(
    'Outcome, restore, independent decks, deep links, enlarged text and 14 widths passed',
  );
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  for (const name of [
    'Home',
    'Tasks',
    'Focus',
    'News',
    'Notes',
    'Vault',
    'Grocery List',
    'Projects',
    'Roadmap',
    'Settings',
    'Events',
  ]) {
    await button(name, nav).click();
    await page.waitForTimeout(350);
  }
  await expect(root()).toBeVisible();
  expect(errors).toEqual([]);
  console.log(
    'Module navigation, Nova, add/move/remove requirement, portal passed. Network diagnostics',
    network.slice(0, 5),
  );
} catch (e) {
  console.log(
    errors,
    (
      await root()
        .innerText({ timeout: 1000 })
        .catch(() => '')
    ).slice(-820),
  );
  throw e;
} finally {
  await browser.close();
}
