import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const site = process.env.NEWS_TEST_URL || "https://lets-do-it-cr4w.vercel.app/";
try {
  const ctx = await browser.newContext({
    viewport: { width: 1360, height: 900 },
    serviceWorkers: "block",
  });
  const visit = async (dest) => {
    const p = await ctx.newPage();
    await p.goto(site, { waitUntil: "domcontentloaded", timeout: 60000 });
    const guest = p.getByRole("button", { name: /Explore Dashboard as Guest/ });
    const nav = p.getByRole("navigation", { name: "Primary navigation" });
    await guest.or(nav).first().waitFor({ timeout: 40000 });
    if (await guest.isVisible()) await guest.click();
    await nav.getByRole("button", { name: dest, exact: true }).click();
    return p;
  };
  const list = await visit("News");
  const article = list.locator("article").first();
  await article.waitFor({ timeout: 45000 });

  if(process.env.NEWS_PERSONALIZE){
    const panel=list.getByRole("region",{name:"Your news preferences"});
    const press=async name=>panel.getByRole("button",{name,exact:true}).click({timeout:10000});
    await panel.getByPlaceholder('city',{exact:true}).fill('Salem',{timeout:10000});
    await press('Next');
    await press('College Student');
    await press('Next');
    await press('Technology');
    await press('Next');
    await press('Tamil');
    await press('Next');
    await press('Save preferences');
    const mobile=await visit("News");
    await mobile.setViewportSize({width:390,height:844});
    const region=mobile.getByRole('region',{name:'Your news preferences'});
    await region.getByRole('button',{name:'Personalize',exact:true}).click();
    await expect(region.getByPlaceholder('city',{exact:true})).toHaveValue('Salem');
    await region.getByRole('button',{name:'Next',exact:true}).click();
    await expect(region.getByRole('button',{name:'College Student'})).toHaveAttribute('aria-pressed','true');
    expect(await region.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy();
    await region.getByRole('button',{name:'Cancel'}).click();
    await mobile.close();
    console.log("Guest onboarding, new tab preferences and mobile panel passed");
  }
  const read = await visit("News");
  const started = Date.now();
  await read.locator("article").first().waitFor();
  console.log("Cached cards ready ms", Date.now() - started);
  await read
    .locator("article")
    .first()
    .click({ position: { x: 15, y: 20 } });
  const open = read.locator("h2").last();
  const heading = await open.innerText();
  const tasks = await visit("Tasks");
  const input = tasks.getByPlaceholder(/Search tasks/).first();
  await input.fill("preserve my filter");
  const query = list.getByPlaceholder(/Search for topics/);
  await query.fill("education");
  await list.getByText(/Search results for/).first().waitFor();
  await list.waitForTimeout(350);
  await list.locator("article").nth(6).scrollIntoViewIfNeeded();
  const offset = () =>
    list.evaluate(() =>
      [...document.querySelectorAll("*")]
        .map((e) => e.scrollTop)
        .filter((v) => v > 0),
    );
  const pos = await offset();
  const docs = await Promise.all(
    [list, read, tasks].map((p) => p.evaluate(() => performance.timeOrigin)),
  );
  console.log("Start", new Date().toISOString(), pos, heading.slice(0, 28));
  expect(pos.length).toBeGreaterThan(0);
  for (let i = 0; i < (process.env.NEWS_SHORT ? 1 : 3); i++) {
    await new Promise((resolve) =>
      setTimeout(resolve, process.env.NEWS_SHORT ? 2000 : 300000),
    );
    expect(await offset()).toEqual(pos);
    expect(await query.inputValue()).toBe("education");
    expect(await open.innerText()).toBe(heading);
    expect(await input.inputValue()).toBe("preserve my filter");
    expect(await input.evaluate((e) => e === document.activeElement)).toBe(
      true,
    );
    expect(
      await Promise.all(
        [list, read, tasks].map((p) =>
          p.evaluate(() => performance.timeOrigin),
        ),
      ),
    ).toEqual(docs);
    console.log(
      "Checkpoint",
      new Date().toISOString(),
      await offset(),
      await list.locator('[title="Last successful news refresh"]').innerText(),
    );
  }
} finally {
  await browser.close();console.log("Closed",new Date().toISOString());
}
