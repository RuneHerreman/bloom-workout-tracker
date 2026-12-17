import type { PromptFrequency } from "../settings/types.ts";
import {t} from "../../i18n/index.ts";

/** Foster's CR-10 verbal anchors; the numbers in between are left unlabelled, as in the original scale. */
export const SESSION_RPE_ANCHORS: Readonly<Record<number, string>> = {
    0: "Rest",
    1: t("Very, very easy"),
    2: "Easy",
    3: "Moderate",
    4: t("Somewhat hard"),
    5: "Hard",
    7: t("Very hard"),
    10: "Maximal",
};

export const SESSION_RPE_VALUES: readonly number[] = Array.from({ length: 11 }, (_, i) => i);

/** Whether to ask a question around a session (the effort rating after it, the check-in before it). "TemplateSessionsOnly" = sessions started from a template. */
export function shouldPrompt(frequency: PromptFrequency, startedFromTemplate: boolean): boolean {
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
        ? t("Between {value} and {value2}", { value: SESSION_RPE_ANCHORS[below].toLowerCase(), value2: SESSION_RPE_ANCHORS[above].toLowerCase() })
        : "";
}

/** The anchors labelled under the scale; the others are named on hover/focus, to keep the row uncrowded. */
export const SESSION_RPE_TICKS: readonly number[] = [0, 3, 5, 7, 10];
