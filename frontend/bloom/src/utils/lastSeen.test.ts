import { describe, expect, it } from "vitest";
import { forgetLast, readLast, writeLast } from "./lastSeen.ts";
import type { SwrStorage } from "./swrCache.ts";

function storage(initial: Record<string, string> = {}): SwrStorage {
    const map = new Map(Object.entries(initial));
    return {
        getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: k => { map.delete(k); },
        get length() { return map.size; }, key: i => [...map.keys()][i] ?? null,
    };
}

describe("what the last visit looked like", () => {
    it("comes back on the next visit", () => {
        const s = storage();
        writeLast("preferences", { modules: { programs: true } }, s);
        expect(readLast("preferences", s)).toEqual({ modules: { programs: true } });
    });

    it("is undefined when there was none, it can't be read or storage is blocked", () => {
        expect(readLast("height", storage())).toBeUndefined();
        expect(readLast("height", storage({ "bloom.last.height": "{broken" }))).toBeUndefined();
        expect(readLast("height", null)).toBeUndefined();
        expect(() => writeLast("height", 1, null)).not.toThrow();
    });

    it("is forgotten for the next person, without touching anything else on the device", () => {
        const s = storage({ theme: "dark" });
        writeLast("user", { id: "1" }, s);
        writeLast("height", 80, s);
        forgetLast(s);
        expect(readLast("user", s)).toBeUndefined();
        expect(readLast("height", s)).toBeUndefined();
        expect(s.getItem("theme")).toBe("dark");
    });
});
