/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Unicode arrows and chevrons never reach the screen: use an icon from components/icons (ChevronRight, ArrowRight, InlineArrow).
const GLYPHS = /[→←›‹»«↗↘]/;
const srcDir = fileURLToPath(new URL("../", import.meta.url));

function files(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) return files(p);
        const rendered = /\.(tsx|css|ts)$/.test(name) && !/\.(test|spec|gen)\.tsx?$/.test(name);
        return rendered ? [p] : [];
    });
}

/** The file without comments, so a glyph in a note to the reader doesn't count. */
function withoutComments(src: string, css: boolean): string {
    const noBlocks = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "));
    return css ? noBlocks : noBlocks.replace(/(^|[^:\\"'`])\/\/.*$/gm, "$1");
}

describe("no text glyphs for arrows and chevrons", () => {
    it("finds the sources", () => {
        expect(files(srcDir).length).toBeGreaterThan(50);
    });

    it("no .ts/.tsx/.css file outside a comment contains → ← › ‹ » « ↗ ↘", () => {
        const offenders: string[] = [];
        for (const file of files(srcDir)) {
            const lines = withoutComments(readFileSync(file, "utf8"), file.endsWith(".css")).split("\n");
            lines.forEach((line, i) => {
                if (GLYPHS.test(line)) offenders.push(`${file.slice(srcDir.length)}:${i + 1}: ${line.trim().slice(0, 90)}`);
            });
        }
        expect(offenders, "Use an icon from components/icons (or ui/InlineArrow) instead of a text arrow").toEqual([]);
    });
});
