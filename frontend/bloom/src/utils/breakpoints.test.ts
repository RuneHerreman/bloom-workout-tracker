/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BREAKPOINTS } from "./breakpoints.ts";

// Read from disk: Vitest stubs CSS imports (even ?raw) to empty strings.
const cssDir = new URL("../assets/css/", import.meta.url);
const stylesheets: Record<string, string> = Object.fromEntries(
    readdirSync(cssDir).filter(f => f.endsWith(".css")).map(f => [f, readFileSync(new URL(f, cssDir), "utf8")]),
);
const allowed = new Set<number>(Object.values(BREAKPOINTS));

describe("breakpoint scale", () => {
    it("finds the stylesheets", () => {
        expect(Object.keys(stylesheets).length).toBeGreaterThan(5);
    });

    it("every width media query uses a value from BREAKPOINTS", () => {
        const offenders: string[] = [];
        for (const [file, css] of Object.entries(stylesheets)) {
            for (const m of css.matchAll(/@media[^{]*?\((min|max)-width:\s*([\d.]+)(px|rem|em)\)/g)) {
                const px = m[3] === "px" ? Number(m[2]) : Number(m[2]) * 16;
                if (!allowed.has(px)) offenders.push(`${file}: ${m[0]}`);
            }
        }
        expect(offenders, `Use a breakpoint from src/utils/breakpoints.ts (${[...allowed].join(", ")})`).toEqual([]);
    });

    it("is desktop-first: only max-width queries", () => {
        const minWidth = Object.entries(stylesheets)
            .filter(([, css]) => /@media[^{]*min-width/.test(css))
            .map(([file]) => file);
        expect(minWidth).toEqual([]);
    });
});
