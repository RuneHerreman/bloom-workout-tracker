// Exact-size screenshots of Bloom screens for the designer/reviewer loop (see SKILL.md).
// The in-app browser pane crops wide viewports, so desktop has to be judged from these files.
//
//   node .agents/skills/ui-design-loop/shots.mjs <outDir> [--only food-day,food-add] [--seed food] [--dark | --dark-only]
//                                                       [--viewports phone,desktop]
//
// Needs the e2e stack: API on :5180 (throwaway Postgres on :5433) and Vite on :5174 (`.claude/launch.json`:
// bloom-api-e2e + bloom-frontend-e2e). Never point it at :5080, the user's own data.
import { createRequire } from "module";
import { mkdirSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(resolve(root, "frontend/bloom/package.json"));
const { chromium } = require("@playwright/test");

const BASE = process.env.SHOTS_BASE ?? "http://localhost:5174";
// The development seed user (frontend/bloom/e2e/seedUser.ts); it only exists in a Development database.
const EMAIL = process.env.E2E_EMAIL ?? "frans.appelmans@gmail.com";
const PASSWORD = process.env.E2E_PASSWORD ?? "test";

const VIEWPORTS = [
    { name: "phone", width: 375, height: 812, mobile: true },
    { name: "tablet", width: 1024, height: 768, mobile: false },
    { name: "desktop", width: 1440, height: 900, mobile: false },
];

const dialog = page => page.getByRole("dialog");
const openAdd = async page => {
    await page.getByRole("button", { name: "Search for a food" }).click();
    await dialog(page).waitFor();
    await page.waitForTimeout(400); // let the entrance animation finish
};

/** name → { path, run(page) }; `full` takes the whole page instead of the viewport. */
const SCENARIOS = {
    "food-day": { path: "/food", full: true, run: async () => {} },
    "food-add": { path: "/food", run: openAdd },
    "food-search": { path: "/food", run: async page => {
        await openAdd(page);
        await page.getByRole("searchbox").fill("ban");
        await page.waitForTimeout(2500);
    } },
    "food-detail": { path: "/food", run: async page => {
        await openAdd(page);
        await dialog(page).getByRole("button", { name: /Banana/ }).first().click();
        await page.waitForTimeout(500);
    } },
    "food-plate": { path: "/food", run: async page => {
        await openAdd(page);
        const quick = dialog(page).getByRole("button", { name: /on the plate/ });
        await quick.nth(0).click();
        await quick.nth(1).click();
        await dialog(page).getByRole("button", { name: /^Plate/ }).click();
        await page.waitForTimeout(500);
    } },
    // The plate on a day without targets: the bars show the plate on top of the day.
    "food-plate-notargets": { path: "/food", before: async page => {
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => route.fulfill({ json: { targets: null } }));
    }, run: async page => {
        await openAdd(page);
        const quick = dialog(page).getByRole("button", { name: /on the plate/ });
        await quick.nth(0).click();
        await quick.nth(1).click();
        await dialog(page).getByRole("button", { name: /^Plate/ }).click();
        await page.waitForTimeout(500);
    } },
    // A plate item opened from the plate: its amount form with Update.
    "food-plate-edit": { path: "/food", run: async page => {
        await openAdd(page);
        await dialog(page).getByRole("button", { name: /on the plate/ }).nth(0).click();
        await dialog(page).getByRole("button", { name: /^Plate/ }).click();
        await dialog(page).locator(".food-plate-edit").first().click();
        await page.waitForTimeout(500);
    } },
    // Hovering an entry shows its remove button (mouse only).
    "food-hover": { path: "/food", run: async page => {
        await page.getByRole("button", { name: /^Penne/ }).first().hover();
        await page.waitForTimeout(300);
    } },
    "food-quick": { path: "/food", run: async page => {
        await openAdd(page);
        await page.getByRole("tab", { name: "Quick add" }).click();
        await page.waitForTimeout(300);
    } },
    // Validation: letters in a number field, then an attempt to log.
    "food-quick-invalid": { path: "/food", run: async page => {
        await openAdd(page);
        await page.getByRole("tab", { name: "Quick add" }).click();
        await dialog(page).getByRole("textbox", { name: /^Calories|^Energy/ }).fill("d5");
        await dialog(page).getByRole("button", { name: /^Log/ }).last().click();
        await page.waitForTimeout(300);
    } },
    "dashboard": { path: "/dashboard", full: true, run: async page => { await page.waitForTimeout(1500); } },
    "dashboard-settings": { path: "/dashboard", run: async page => {
        await page.getByRole("button", { name: "Dashboard settings" }).click();
        await page.waitForTimeout(500);
    } },
    // Phone only: the + sheet and the More sheet.
    "nav-log": { path: "/dashboard", run: async page => {
        await page.getByRole("button", { name: "Log", exact: true }).click();
        await page.waitForTimeout(400);
    } },
    "nav-more": { path: "/dashboard", run: async page => {
        await page.getByRole("button", { name: "More" }).click();
        await page.waitForTimeout(400);
    } },
    "food-entry": { path: "/food", run: async page => {
        await page.getByRole("button", { name: /Penne/ }).first().click();
        await page.waitForTimeout(500);
    } },
};

async function seedFood(page) {
    // Through the app's own modules (Vite dev serves /src), so the seed goes the same way the UI does.
    await page.evaluate(async () => {
        const api = await import("/src/features/food/api.ts");
        const outbox = await import("/src/features/food/outbox.ts");
        const { localToday } = await import("/src/features/body/api.ts");
        const today = localToday();
        if ((await api.getFoods()).some(f => f.name === "Penne")) return;
        await api.setTargets({ kcal: 2200, proteinG: 150, carbsG: 240, fatG: 70, from: today });
        const defs = [
            ["Skyr Icelandic style natural", "Albert Heijn", { kcal: 63, proteinG: 11, carbsG: 4, fatG: 0.2 }, [{ name: "pot", grams: 450 }]],
            ["Granola protein peanut butter", "Holie's", { kcal: 466, proteinG: 20, carbsG: 43, fatG: 27 }, [{ name: "serving", grams: 15 }]],
            ["Penne", "Barilla", { kcal: 359, proteinG: 12.5, carbsG: 71, fatG: 2 }, []],
            ["Tomato & mascarpone sauce", "Tesco", { kcal: 96, proteinG: 2, carbsG: 7, fatG: 6.5 }, [{ name: "jar", grams: 340 }]],
            ["Banana", null, { kcal: 89, proteinG: 1.1, carbsG: 23, fatG: 0.3 }, [{ name: "medium", grams: 118 }]],
            ["Gouda jeune 48+ with a long product name", "Bouter Group", { kcal: 344, proteinG: 23, carbsG: 0.5, fatG: 28 }, [{ name: "slice", grams: 20 }]],
        ];
        const foods = [];
        for (const [name, brand, per100G, servings] of defs) foods.push(await api.createFood({ name, brand, per100G, servings }));
        const [y, m, d] = today.split("-").map(Number);
        const log = async (food, grams, h, min, servingName = null, servingCount = null) => {
            const loggedAt = new Date(y, m - 1, d, h, min).toISOString();
            const k = grams / 100, p = food.per100G;
            const nutrients = { kcal: p.kcal * k, proteinG: p.proteinG * k, carbsG: p.carbsG * k, fatG: p.fatG * k };
            await outbox.saveFoodEntry(today, { foodId: food.id, grams, servingName, servingCount, loggedAt },
                { name: food.name, brand: food.brand, foodId: food.id, grams, servingName, servingCount, nutrients, per100G: p, loggedAt });
        };
        await log(foods[0], 450, 8, 25, "pot", 1);
        await log(foods[1], 30, 8, 25, "serving", 2);
        await log(foods[4], 118, 10, 40, "medium", 1);
        await log(foods[2], 120, 12, 3);
        await log(foods[3], 170, 12, 3, "jar", 0.5);
        await log(foods[5], 60, 15, 10, "slice", 3);
    });
}

const args = process.argv.slice(2);
const out = resolve(args[0] ?? "shots");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : Object.keys(SCENARIOS);
const seed = args.includes("--seed") ? args[args.indexOf("--seed") + 1] : null;
const themes = args.includes("--dark-only") ? ["dark"] : args.includes("--dark") ? ["light", "dark"] : ["light"];
const vpNames = args.includes("--viewports") ? args[args.indexOf("--viewports") + 1].split(",") : VIEWPORTS.map(v => v.name);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const login = await browser.newContext();
const lp = await login.newPage();
await lp.goto(`${BASE}/login`);
await lp.getByPlaceholder("Email").fill(EMAIL);
await lp.getByPlaceholder("Password").fill(PASSWORD);
await lp.getByRole("button", { name: "Log In" }).click();
await lp.waitForURL(/dashboard/);
if (seed === "food") await seedFood(lp);
const storageState = await login.storageState();
await login.close();

const problems = [];
for (const theme of themes) {
    for (const vp of VIEWPORTS.filter(v => vpNames.includes(v.name))) {
        const ctx = await browser.newContext({
            storageState, viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile,
        });
        await ctx.addInitScript(t => localStorage.setItem("theme", t), theme);
        for (const name of only) {
            const s = SCENARIOS[name];
            if (!s) { problems.push(`unknown scenario ${name}`); continue; }
            const page = await ctx.newPage();
            const errors = [];
            page.on("pageerror", e => errors.push(e.message));
            try {
                if (s.before) await s.before(page);
                await page.goto(`${BASE}${s.path}`);
                await page.locator(".food-week-ring").first().waitFor({ timeout: 15000 });
                // Targets load after the day: wait for them (the seeded 2,200 kcal) so dialogs show their rings and bars.
                await page.getByText("2,200").first().waitFor({ timeout: 5000 }).catch(() => {});
                await page.waitForTimeout(800);
                await s.run(page);
                // No selected text or focus ring in the picture (the amount field selects its "1" on focus).
                await page.evaluate(() => (document.activeElement)?.blur?.());
                const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
                if (wide > 0) problems.push(`${name} ${vp.name} ${theme}: page scrolls sideways by ${wide}px`);
                // The app scrolls inside its own layout, so Playwright's fullPage stops at the viewport: grow the
                // viewport to the content instead.
                if (s.full) {
                    const h = await page.evaluate(() => Math.max(...[...document.querySelectorAll("*")].map(e => e.scrollHeight)));
                    await page.setViewportSize({ width: vp.width, height: Math.min(h + 100, 4000) });
                    await page.waitForTimeout(300);
                }
                await page.screenshot({ path: `${out}/${name}--${vp.name}--${theme}.png`, animations: "disabled" });
                if (s.full) await page.setViewportSize({ width: vp.width, height: vp.height });
            } catch (e) {
                problems.push(`${name} ${vp.name} ${theme}: ${String(e.message).split("\n")[0]}`);
            }
            if (errors.length) problems.push(`${name} ${vp.name} ${theme}: page errors: ${errors.join(" | ")}`);
            await page.close();
        }
        await ctx.close();
    }
}
await browser.close();
console.log(`screenshots in ${out}`);
console.log(problems.length ? `problems:\n- ${problems.join("\n- ")}` : "no problems");
