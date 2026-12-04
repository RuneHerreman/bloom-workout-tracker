import type { PromptFrequency } from "../../assets/js/data/apiTypes.ts";

/** Foster's CR-10 verbal anchors; the numbers in between are left unlabelled, as in the original scale. */
export const SESSION_RPE_ANCHORS: Readonly<Record<number, string>> = {
    0: "Rest",
    1: "Very, very easy",
    2: "Easy",
    3: "Moderate",
    4: "Somewhat hard",
    5: "Hard",
    7: "Very hard",
    10: "Maximal",
};

export const SESSION_RPE_VALUES: readonly number[] = Array.from({ length: 11 }, (_, i) => i);

/** Whether to ask for the rating right after a session was saved. "TemplateSessionsOnly" = sessions started from a template. */
export function shouldPromptSessionRpe(frequency: PromptFrequency, startedFromTemplate: boolean): boolean {
    if (frequency === "Always") return true;
    if (frequency === "TemplateSessionsOnly") return startedFromTemplate;
    return false;
}

/** Whether the picker can be used at all (to rate, or to change a rating later). "Never" hides the feature; saved ratings are kept. */
export function isSessionRpeEnabled(frequency: PromptFrequency): boolean {
    return frequency !== "Never";
}

/** "Very hard" for 7; for the unlabelled numbers, where they sit between two anchors. */
export function describeSessionRpe(value: number): string {
    const exact = SESSION_RPE_ANCHORS[value];
    if (exact) return exact;
    const anchors = Object.keys(SESSION_RPE_ANCHORS).map(Number).sort((a, b) => a - b);
    const below = [...anchors].reverse().find(a => a < value);
    const above = anchors.find(a => a > value);
    return below !== undefined && above !== undefined
        ? `Between ${SESSION_RPE_ANCHORS[below].toLowerCase()} and ${SESSION_RPE_ANCHORS[above].toLowerCase()}`
        : "";
}

/** The anchors as one line, shown until a number is picked. */
export const SESSION_RPE_LEGEND = Object.entries(SESSION_RPE_ANCHORS).map(([n, label]) => `${n} ${label}`).join(" · ");
