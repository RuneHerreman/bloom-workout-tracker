import { describe, expect, it } from "vitest";
import { createSwrCache, invalidateSwr, onSwrInvalidated, type SwrStorage } from "./swrCache.ts";

function fakeStorage(): SwrStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
        data,
        getItem: k => data.get(k) ?? null,
        setItem: (k, v) => { data.set(k, v); },
        removeItem: k => { data.delete(k); },
        get length() { return data.size; },
        key: i => Array.from(data.keys())[i] ?? null,
    };
}

describe("swrCache", () => {
    it("gives back what was written, per user", () => {
        const c = createSwrCache<{ n: number }>("t1", null);
        c.write("a", { n: 1 }, c.begin());
        expect(c.read("a")).toEqual({ n: 1 });
        expect(c.read("b")).toBeUndefined();
    });

    it("survives a reload through storage, and only for the same user", () => {
        const s = fakeStorage();
        createSwrCache<number>("t2", s).write("a", 7, 0);
        const reloaded = createSwrCache<number>("t2", s);
        expect(reloaded.read("a")).toBe(7);
        expect(reloaded.read("b")).toBeUndefined();
    });

    it("leaves out what another build of the app stored, and replaces it", () => {
        const s = fakeStorage();
        createSwrCache<number>("t8", s, "old").write("a", 1, 0);
        s.setItem("bloom.swr.t8.b", JSON.stringify({ v: 2 }));   // from before answers were marked
        const updated = createSwrCache<number>("t8", s, "new");
        expect([updated.read("a"), updated.read("b")]).toEqual([undefined, undefined]);
        updated.write("a", 3, updated.begin());
        expect(createSwrCache<number>("t8", s, "new").read("a")).toBe(3);
    });

    it("clearing forgets memory and storage, but only this cache's keys", () => {
        const s = fakeStorage();
        s.setItem("other", "x");
        const c = createSwrCache<number>("t3", s);
        c.write("a", 1, c.begin());
        c.clear();
        expect(c.read("a")).toBeUndefined();
        expect(s.getItem("other")).toBe("x");
        expect(createSwrCache<number>("t3", s).read("a")).toBeUndefined();
    });

    it("ignores an answer that was fetched before an invalidation", () => {
        const c = createSwrCache<number>("t4", null);
        const token = c.begin();
        c.clear();
        expect(c.isCurrent(token)).toBe(false);
        expect(c.write("a", 1, token)).toBe(false);
        expect(c.read("a")).toBeUndefined();
        expect(c.write("a", 2, c.begin())).toBe(true);
    });

    it("invalidateSwr clears every cache", () => {
        const a = createSwrCache<number>("t5", null), b = createSwrCache<number>("t6", null);
        a.write("u", 1, a.begin());
        b.write("u", 2, b.begin());
        invalidateSwr();
        expect([a.read("u"), b.read("u")]).toEqual([undefined, undefined]);
    });

    it("tells listeners when everything was invalidated", () => {
        let calls = 0;
        onSwrInvalidated(() => { calls++; });
        invalidateSwr();
        expect(calls).toBe(1);
    });

    it("a broken payload in storage reads as nothing", () => {
        const s = fakeStorage();
        s.setItem("bloom.swr.t7.a", "{nope");
        expect(createSwrCache<number>("t7", s).read("a")).toBeUndefined();
    });
});
