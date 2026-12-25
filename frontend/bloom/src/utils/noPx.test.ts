/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = new URL("../", import.meta.url);
const stylesheets = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".css"));

describe("sizes", () => {
    it("are in rem, never in px", () => {
        expect(stylesheets.length).toBeGreaterThan(30);
        const offenders = stylesheets.flatMap(f => {
            const css = readFileSync(new URL(f.replaceAll("\\", "/"), src), "utf8").replace(/\/\*[\s\S]*?\*\/|url\([^)]*\)/g, "");
            return [...css.matchAll(/[^\n;{]*\d*\.?\d+px\b[^\n;}]*/g)].map(m => `${f}: ${m[0].trim()}`);
        });
        expect(offenders).toEqual([]);
    });
});
