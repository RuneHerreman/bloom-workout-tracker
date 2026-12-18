import { beforeEach, describe, expect, it, vi } from "vitest";
import { aliasFor, rememberAlias } from "./aliases.ts";

describe("food aliases", () => {
    beforeEach(() => {
        const store = new Map<string, string>();
        vi.stubGlobal("localStorage", {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => void store.set(k, v),
        });
    });

    it("remembers what a word was changed to, whatever its case or accents", () => {
        rememberAlias("Wortelwrap", "f1");
        expect(aliasFor("wortelwrap")).toBe("f1");
        expect(aliasFor("Crème")).toBeNull();
    });

    it("keeps the latest pick for a word", () => {
        rememberAlias("paprika", "f1");
        rememberAlias("paprika", "f2");
        expect(aliasFor("paprika")).toBe("f2");
    });

    it("survives a broken store", () => {
        localStorage.setItem("bloom.food.aliases", "{nope");
        expect(aliasFor("paprika")).toBeNull();
        rememberAlias("paprika", "f1");
        expect(aliasFor("paprika")).toBe("f1");
    });
});
