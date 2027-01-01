import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import type { LoggedSet, SetMarker } from "../api.ts";
import { workingSetNumbers } from "../logbookUtils.ts";
import SetMarkerButton from "./SetMarkerButton.tsx";

it("shows every set type there is, a cardio session's recovery and cool-down too", () => {
    const every: Record<SetMarker, string> = { WarmUp: "W", DropSet: "D", Failure: "F", Recovery: "R", CoolDown: "C" };
    for (const [marker, short] of Object.entries(every))
        expect(renderToString(createElement(SetMarkerButton, { marker: marker as SetMarker, number: 1, cardio: true, onChange: () => {} })), marker).toContain(`>${short}</button>`);
});

it("numbers only the hard sets", () => {
    const sets = (["WarmUp", null, "Recovery", null, "CoolDown"] as const).map(marker => ({ marker }) as LoggedSet);
    expect(workingSetNumbers(sets)).toEqual([0, 1, 0, 2, 0]);
});
