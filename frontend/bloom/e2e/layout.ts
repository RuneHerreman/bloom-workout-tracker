import type { Page } from "@playwright/test";

export interface LayoutIssue {
    rule: "page-scrolls-sideways" | "element-off-screen" | "text-clipped" | "tap-target-too-small" | "field-zooms-on-ios";
    element: string;
    detail: string;
}

/** Wait until the page has data, fonts, no loading placeholders and no running entrance animations, so we measure the real layout. */
export async function settle(page: Page) {
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"], .skeleton, .loading, .spinner'), null, { timeout: 10_000 })
        .catch(() => { /* a page may legitimately keep a spinner; the checks still run */ });
    // A dialog or card that is still fading in measures as too faint; endless animations (skeletons) are left alone.
    await page.waitForFunction(() => document.getAnimations()
        .every(a => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 3_000 }).catch(() => {});
}

/**
 * Measures the rendered page in the browser and returns every layout problem found.
 *
 *  - page-scrolls-sideways: the document is wider than the viewport (the classic mobile bug).
 *  - element-off-screen:    a visible element pokes past the left/right edge and no ancestor clips or
 *                           scrolls it, so part of it is unreachable. Only the outermost offender is listed.
 *  - text-clipped:          a box hides overflowing text without an ellipsis or line clamp, so words are cut.
 *  - tap-target-too-small:  (touch viewports) a control smaller than 24×24 CSS px, the WCAG 2.2 AA minimum.
 *                           Our own rule is 44 px for primary controls, see AGENTS.md; 24 is the hard floor.
 */
export async function findLayoutIssues(page: Page, opts: { touch: boolean }): Promise<LayoutIssue[]> {
    return page.evaluate(({ touch }) => {
        const issues: { rule: string; element: string; detail: string }[] = [];
        const vw = document.documentElement.clientWidth;
        const TOL = 1;

        const describe = (el: Element): string => {
            const parts: string[] = [];
            let cur: Element | null = el;
            for (let i = 0; cur && cur !== document.body && i < 3; i++, cur = cur.parentElement) {
                const id = cur.id ? `#${cur.id}` : "";
                const cls = [...cur.classList].slice(0, 2).map(c => `.${c}`).join("");
                parts.unshift(`${cur.tagName.toLowerCase()}${id}${cls}`);
            }
            const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
            return parts.join(" > ") + (text ? ` "${text}"` : "");
        };

        /** Visually hidden on purpose (screen-reader-only text): a 1px clipped box. */
        const isScreenReaderOnly = (el: Element): boolean => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return (r.width <= 1 && r.height <= 1) || s.clip === "rect(0px, 0px, 0px, 0px)" || s.clipPath === "inset(50%)";
        };

        const isShown = (el: Element): boolean => {
            if (el.closest('[aria-hidden="true"], [inert], template, svg defs')) return false;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        };

        /** An ancestor that clips or scrolls horizontally makes overflow intentional (carousels, tables, drawers). */
        const clippedByAncestor = (el: Element): boolean => {
            for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
                if (a === document.body) return false;
                const ox = getComputedStyle(a).overflowX;
                if (ox !== "visible") return true;
            }
            return false;
        };

        // 1. sideways scrolling
        const sw = document.documentElement.scrollWidth;
        if (sw > vw + TOL) issues.push({ rule: "page-scrolls-sideways", element: "html", detail: `document is ${sw}px wide in a ${vw}px viewport` });

        // 2. elements off screen
        const offenders = new Set<Element>();
        for (const el of document.body.querySelectorAll("*")) {
            if (!isShown(el)) continue;
            const r = el.getBoundingClientRect();
            const out = r.right > vw + TOL || r.left < -TOL;
            if (!out) continue;
            if (getComputedStyle(el).position === "fixed" && (r.right <= 0 || r.left >= vw)) continue; // parked off-canvas
            if (clippedByAncestor(el)) continue;
            if (el.parentElement && offenders.has(el.parentElement)) { offenders.add(el); continue; }
            offenders.add(el);
            issues.push({ rule: "element-off-screen", element: describe(el), detail: `spans x ${Math.round(r.left)}…${Math.round(r.right)} in a ${vw}px viewport` });
        }

        // 3. clipped text
        for (const el of document.body.querySelectorAll("*")) {
            if (!isShown(el) || isScreenReaderOnly(el)) continue;
            const s = getComputedStyle(el);
            if (s.overflowX !== "hidden" && s.overflowX !== "clip") continue;
            if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none" && s.webkitLineClamp !== "") continue;
            const hasOwnText = [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
            if (!hasOwnText) continue;
            if (el.scrollWidth > el.clientWidth + TOL)
                issues.push({ rule: "text-clipped", element: describe(el), detail: `text needs ${el.scrollWidth}px, box is ${el.clientWidth}px` });
        }

        // 4. tap targets
        if (touch) {
            const controls = document.body.querySelectorAll(
                'button, [role="button"], [role="tab"], [role="switch"], select, a[href], input:not([type="hidden"])');
            for (const el of controls) {
                if (!isShown(el)) continue;
                // Links inside running text are exempt (WCAG 2.5.8 "inline" exception): an inline <a>
                // whose parent holds more text than the link itself.
                if (el.tagName === "A" && getComputedStyle(el).display === "inline"
                    && (el.parentElement?.textContent ?? "").trim().length > (el.textContent ?? "").trim().length) continue;
                // A control inside a <label> uses the label's box as its target.
                const target = el.closest("label") ?? el;
                const r = target.getBoundingClientRect();
                if (r.width < 24 - TOL || r.height < 24 - TOL)
                    issues.push({ rule: "tap-target-too-small", element: describe(el), detail: `${Math.round(r.width)}×${Math.round(r.height)}px` });
            }

            // 5. fields iOS would zoom into
            for (const el of document.body.querySelectorAll('input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="range"], [type="file"]), select, textarea')) {
                if (!isShown(el)) continue;
                const size = parseFloat(getComputedStyle(el).fontSize);
                if (size < 16) issues.push({ rule: "field-zooms-on-ios", element: describe(el), detail: `font-size ${size}px, needs 16px` });
            }
        }

        return issues;
    }, opts) as Promise<LayoutIssue[]>;
}

export const formatIssues = (issues: LayoutIssue[]) =>
    issues.map(i => `  [${i.rule}] ${i.element}\n      ${i.detail}`).join("\n");
