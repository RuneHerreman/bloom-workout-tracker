import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { findLayoutIssues, formatIssues, settle } from "./layout.ts";

/**
 * For every page × every viewport project:
 *   1. nothing is clipped or scrolls sideways, text isn't cut, touch targets are big enough (layout.ts)
 *   2. no serious/critical WCAG 2.2 AA violations (axe-core)
 *   3. a full-page screenshot is attached to the HTML report, for eyeballing the flow per band
 */
export async function checkPage(page: Page, path: string, testInfo: TestInfo, interact?: (page: Page) => Promise<void>) {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));

    await page.goto(path);
    await settle(page);
    expect(new URL(page.url()).pathname, "page redirected; is the seed user logged in?").toBe(path.split(/[?#]/)[0]);

    if (interact) {
        await interact(page);
        await settle(page);
    }

    await testInfo.attach("full-page", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

    const touch = !!testInfo.project.use.hasTouch;
    const issues = await findLayoutIssues(page, { touch });
    // Soft assertions: one run reports layout, a11y and runtime errors together. Counts keep the output
    // to our own readable message instead of a deep-equality dump.
    expect.soft(issues.length, `Layout issues on ${path} at ${testInfo.project.name}:\n${formatIssues(issues)}\n`).toBe(0);

    const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
    const blocking = [];
    for (const v of axe.violations.filter(v => v.impact === "serious" || v.impact === "critical")) {
        const nodes = v.id === "target-size" ? await withoutScrolledUnder(page, v.nodes) : v.nodes;
        if (nodes.length) blocking.push({ ...v, nodes });
    }
    const summary = blocking.map(v => `  [axe:${v.id}] ${v.help}\n      ${v.nodes.slice(0, 4).map(n => n.target.join(" ")).join("\n      ")}`).join("\n");
    expect.soft(blocking.length, `Accessibility violations on ${path} at ${testInfo.project.name}:\n${summary}\n`).toBe(0);

    expect.soft(errors, "uncaught errors in the page").toEqual([]);
}

/**
 * Drops targets that only count as too small because a fixed or sticky bar (the bottom nav, a dialog's backdrop)
 * happens to cover part of them at this scroll position. Their full size is checked by findLayoutIssues.
 */
async function withoutScrolledUnder<T extends { target: unknown[]; failureSummary?: string }>(page: Page, nodes: T[]): Promise<T[]> {
    const kept: T[] = [];
    for (const node of nodes) {
        const covered = node.failureSummary?.includes("obscured") && await page.evaluate(selector => {
            const el = document.querySelector(selector);
            if (!el) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 24 || r.height < 24) return false;
            const x = r.left + r.width / 2;
            return [r.top + 2, r.top + r.height / 2, r.bottom - 2].some(y => {
                for (let a = document.elementFromPoint(x, y); a && !a.contains(el); a = a.parentElement) {
                    if (["fixed", "sticky"].includes(getComputedStyle(a).position)) return true;
                }
                return false;
            });
        }, String(node.target[0]));
        if (!covered) kept.push(node);
    }
    return kept;
}

/**
 * Picks `date` (yyyy-MM-dd) in the kit's DatePicker: the native date input on touch, the drawn calendar elsewhere
 * (opened, zoomed out to the months, stepped to the year, the month and the day clicked).
 */
export async function pickDate(page: Page, field: Locator, date: string) {
    if (await field.evaluate(el => el.tagName === "INPUT")) return field.fill(date);
    await field.click();
    const [year, month] = date.split("-").map(Number);
    const title = page.locator(".ui-cal-title");
    await title.click();
    const away = year - Number(await title.innerText());
    const step = page.locator(".ui-cal-step");
    for (let i = 0; i < Math.abs(away); i++) await (away < 0 ? step.first() : step.last()).click();
    await page.locator(".ui-cal-cell").nth(month - 1).click();
    await page.locator(`.ui-cal-day[data-date="${date}"]`).click();
}

/** The list of workouts, for a faked answer. Everyday activity comes from the same address with `?kind=Everyday`. */
export const isWorkoutList = (url: URL) => url.pathname.endsWith("/api/logs") && url.searchParams.get("kind") !== "Everyday";
