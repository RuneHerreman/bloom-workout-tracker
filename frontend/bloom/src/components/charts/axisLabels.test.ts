import { describe, expect, it } from "vitest";
import { placeLabels } from "./axis.ts";

describe("date labels under a chart", () => {
    it("are centred, and line up with an edge they would stick out of", () => {
        expect(placeLabels([{ x: 5, label: "28 Sept" }, { x: 150, label: "9 Nov" }, { x: 299, label: "21 Dec" }], 300))
            .toEqual([{ x: 0, label: "28 Sept", anchor: "start" }, { x: 150, label: "9 Nov", anchor: "middle" }, { x: 300, label: "21 Dec", anchor: "end" }]);
    });

    it("give way to the one before when there is no room for both", () => {
        expect(placeLabels([{ x: 5, label: "28 Sept" }, { x: 49, label: "19 Oct" }, { x: 93, label: "9 Nov" }], 208).map(k => k.label)).toEqual(["28 Sept", "9 Nov"]);
    });
});
