import { describe, expect, it } from "vitest";
import { BODY_BACK, BODY_FRONT, BODY_OUTLINE } from "./bodyMapPaths.ts";

const NUMBER = /^[\s,]*([+-]?(?:\d+\.?\d*|\.\d+))/;
const FLAG = /^[\s,]*([01])/;
const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/**
 * What a browser would stop drawing at, or null when the path is fine. Follows the SVG grammar:
 * an arc's two flags are single characters, so in "0 01.2" they are 0 and 1, followed by .2.
 */
function pathError(d: string): string | null {
    if (!/^\s*[mM]/.test(d)) return "doesn't start with a move";
    for (const [whole, command, body] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
        const count = ARGS[command.toLowerCase()];
        if (count === undefined) return `unknown command in "${whole}"`;
        let rest = body, read = 0;
        while (rest.trim()) {
            const isFlag = command.toLowerCase() === "a" && [3, 4].includes(read % 7);
            const match = (isFlag ? FLAG : NUMBER).exec(rest);
            if (!match) return `expected ${isFlag ? "an arc flag (0 or 1)" : "a number"} in "${whole}"`;
            rest = rest.slice(match[0].length);
            read++;
        }
        if (count === 0 ? read > 0 : read === 0 || read % count > 0) return `${read} numbers in "${whole}"`;
    }
    return null;
}

describe("body map paths", () => {
    const paths = [
        ...BODY_FRONT.flatMap(p => p.paths.map((d, i) => [`front ${p.slug} ${i}`, d])),
        ...BODY_BACK.flatMap(p => p.paths.map((d, i) => [`back ${p.slug} ${i}`, d])),
        ["front outline", BODY_OUTLINE.front],
        ["back outline", BODY_OUTLINE.back],
    ];

    it.each(paths)("%s is valid SVG path data", (_, d) => {
        expect(pathError(d)).toBeNull();
    });

    it("spots corrupted arc flags", () => {
        expect(pathError("M0 0a.58.0 31 0.4.2z")).toContain("arc flag");
        expect(pathError("M0 0a.61.61 0 01.2.98z")).toBeNull();
    });
});
