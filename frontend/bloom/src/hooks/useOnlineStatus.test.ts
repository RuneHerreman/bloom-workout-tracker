import { describe, expect, it, vi } from "vitest";
import { subscribeToConnectivity } from "./useOnlineStatus.ts";

describe("subscribeToConnectivity", () => {
    it("notifies on online and offline events until unsubscribed", () => {
        const source = new EventTarget();
        const onChange = vi.fn();
        const unsubscribe = subscribeToConnectivity(source, onChange);

        source.dispatchEvent(new Event("offline"));
        source.dispatchEvent(new Event("online"));
        expect(onChange).toHaveBeenCalledTimes(2);

        unsubscribe();
        source.dispatchEvent(new Event("offline"));
        expect(onChange).toHaveBeenCalledTimes(2);
    });
});
