import { describe, expect, it } from "vitest";
import { itemClientId, previewsOf } from "./outbox.ts";

describe("itemClientId", () => {
    const group = "8f14e45f-ceea-467f-a8f5-4b3c1e1a0c2d";

    it("gives the same ids as the server (FasterLoggingTests.ItemClientIds_AreDistinct_StableAndMatchTheWebApp)", () => {
        expect(itemClientId(group, 0)).toBe("8f14e45f-ceea-467f-a8f5-4b3c1e1a0c2c");
        expect(itemClientId(group, 1)).toBe("8f14e45f-ceea-467f-a8f5-4b3c1e1a0c2f");
    });

    it("gives every item of a request its own id", () => {
        const ids = Array.from({ length: 30 }, (_, i) => itemClientId(group, i));
        expect(new Set([...ids, group]).size).toBe(31);
    });
});

describe("previewsOf", () => {
    it("reads requests saved with one preview and with several", () => {
        const e = { id: "a" } as never;
        expect(previewsOf({ preview: e })).toEqual([e]);
        expect(previewsOf({ previews: [e, e] })).toHaveLength(2);
        expect(previewsOf({})).toEqual([]);
    });
});
