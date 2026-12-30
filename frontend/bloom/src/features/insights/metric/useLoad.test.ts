// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { invalidateSwr } from "../../../utils/swrCache.ts";
import { preload, useLoad } from "./useLoad.ts";

describe("loading something before its page opens", () => {
    it("asks once, however often it is hinted at, also while the first request is on its way", async () => {
        const load = vi.fn(() => Promise.resolve("track"));
        await Promise.all([preload({ key: "once", load }), preload({ key: "once", load })]);
        await preload({ key: "once", load });
        expect(load).toHaveBeenCalledTimes(1);
    });

    it("asks again after a write, and doesn't keep an answer from before it", async () => {
        let answer: (value: string) => void = () => {};
        const slow = vi.fn(() => new Promise<string>(resolve => { answer = resolve; }));
        const first = preload({ key: "write", load: slow });
        invalidateSwr();
        answer("from before the write");
        await first;
        const again = vi.fn(() => Promise.resolve("fresh"));
        await preload({ key: "write", load: again });
        expect(again).toHaveBeenCalledTimes(1);
    });

    it("stays quiet when it fails, so the page itself can try again", async () => {
        await expect(preload({ key: "fails", load: () => Promise.reject(new Error("offline")) })).resolves.toBeUndefined();
        const retry = vi.fn(() => Promise.resolve("ok"));
        await preload({ key: "fails", load: retry });
        expect(retry).toHaveBeenCalledTimes(1);
    });

    it("stays on screen after a write, also when it was already known before the page opened", async () => {
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        const load = () => Promise.resolve("sick days");
        await preload({ key: "known", load });
        const box = document.createElement("div");
        const Page = ({ round }: { round: number }) => createElement("p", { title: String(round) }, useLoad("known", load).data ?? "gone");
        const root = createRoot(box);
        act(() => root.render(createElement(Page, { round: 1 })));
        expect(box.textContent).toBe("sick days");
        invalidateSwr();
        act(() => root.render(createElement(Page, { round: 2 })));
        expect(box.textContent).toBe("sick days");
        act(() => root.unmount());
        vi.unstubAllGlobals();
    });

    it("has nothing to do for a log without a track", async () => {
        await expect(preload(null)).resolves.toBeUndefined();
    });
});
