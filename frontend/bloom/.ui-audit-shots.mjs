import { chromium } from "@playwright/test";
const BASE = "http://localhost:5174", out = process.argv[2];
const runs = JSON.parse(process.argv[3]);
const browser = await chromium.launch();
const lc = await browser.newContext(); const lp = await lc.newPage();
await lp.goto(`${BASE}/login`); await lp.getByPlaceholder("Email").fill("frans.appelmans@gmail.com"); await lp.getByPlaceholder("Password").fill("test");
await lp.keyboard.press("Enter"); await lp.waitForURL(u => !u.pathname.startsWith("/login"), { timeout: 15000 });
const storageState = await lc.storageState(); await lc.close();
const VP = { phone: { width: 375, height: 812, isMobile: true, hasTouch: true }, tablet: { width: 768, height: 1024, hasTouch: true }, desktop: { width: 1366, height: 900 }, wide: { width: 1850, height: 980 } };
for (const r of runs) {
  const ctx = await browser.newContext({ storageState, viewport: { width: VP[r.vp].width, height: VP[r.vp].height }, isMobile: !!VP[r.vp].isMobile, hasTouch: !!VP[r.vp].hasTouch, colorScheme: r.theme ?? "light" });
  await ctx.addInitScript(([t, d]) => { localStorage.setItem("theme", t); if (d) localStorage.setItem("bloom.logDraft", d); }, [r.theme ?? "light", r.draft ?? null]);
  const page = await ctx.newPage(); await page.goto(BASE + r.path); await page.waitForTimeout(r.wait ?? 3000);
  if (r.click) { await page.getByRole("button", { name: r.click }).first().click(); await page.waitForTimeout(800); }
  if (r.scroll) { await page.mouse.wheel(0, r.scroll); await page.waitForTimeout(600); }
  if (r.el) {
    const el = page.locator(r.el).first(); await el.scrollIntoViewIfNeeded();
    if (r.hover) { const b = await el.boundingBox(); await page.mouse.move(b.x + b.width * r.hover, b.y + b.height * 0.7); await page.waitForTimeout(400); }
    await el.screenshot({ path: `${out}/${r.name}.png`, animations: "disabled" });
  } else await page.screenshot({ path: `${out}/${r.name}.png`, fullPage: !!r.full, animations: "disabled" });
  await ctx.close();
}
await browser.close(); console.log("ok");
