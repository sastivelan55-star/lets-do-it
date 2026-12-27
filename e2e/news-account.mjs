import { chromium, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
const browser = await chromium.launch({ channel: "chrome", headless: false });
const label = "Sync check " + randomUUID().slice(0, 8);
const session = async () => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  await page.goto("https://lets-do-it-cr4w.vercel.app/", {
    waitUntil: "domcontentloaded",
  });
  const news = async () => {
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    await nav
      .getByRole("button", { name: "News", exact: true })
      .click({ timeout: 600000 });
    const panel = page.getByRole("region", { name: "Your news preferences" });
    await expect(
      panel.getByRole("status").filter({ hasText: "Synced" }),
    ).toBeVisible({ timeout: 25000 });
    await panel.getByText("Filters & saved searches", { exact: true }).click();
    return panel;
  };
  return { news, page };
};
try {
  const a = await session(),
    b = await session();
  console.log("Waiting for direct sign-in in two windows");
  const [first, second] = await Promise.all([a.news(), b.news()]);
  const btn = (panel) =>
    panel.getByRole("button", { name: label, exact: true });
  if ((await first.getByPlaceholder("Preset name").count()) !== 1)
    throw Error("Missing preset field");
  if ((await first.getByRole("button", { name: /^Remove / }).count()) >= 30)
    throw Error("Cannot add without replacing a preset");
  const persist = async (action) => {
    const response = a.page.waitForResponse(
      (r) =>
        r.url().includes("/rest/v1/news_readers") &&
        r.request().method() === "POST" &&
        r.ok(),
    );
    await action();
    await response;
  };
  try {
    await first.getByPlaceholder("Preset name").fill(label);
    await persist(() =>
      first.getByRole("button", { name: "Save search", exact: true }).click(),
    );
    await b.page.reload();
    const result = await b.news();
    await expect(btn(result)).toBeVisible({ timeout: 12000 });
    console.log("Signed-in preset restored in second isolated session");
  } finally {
    const remove = first.getByRole("button", {
      name: "Remove " + label,
      exact: true,
    });
    if (await remove.count()) await persist(() => remove.click());
  }
  await b.page.reload();
  await expect(btn(await b.news())).toHaveCount(0);
  console.log("Temporary preset removal verified");
} finally {
  await browser.close();
}
