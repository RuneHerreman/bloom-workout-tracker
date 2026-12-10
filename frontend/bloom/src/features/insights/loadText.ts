// The words around the training load chart. The ramp only says how fast load is changing: the evidence doesn't support
// reading an injury risk from it (Impellizzeri et al. 2020), so no text here may.

import type { LoadCoverage, TrainingLoadData } from "./api.ts";

/** Four weeks of data before form means something; the API's `building` uses the same number. */
export const BUILDING_DAYS = 28;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const signed = (v: number) => {
    const r = Math.round(v);
    return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : "0";
};

/** What each line and bar means, for the hints next to the numbers and the methods page. */
export function explain(days: Pick<TrainingLoadData, "fitnessDays" | "fatigueDays">) {
    return {
        load: "How hard a day was: your effort rating (0–10) × minutes, added up over its sessions.",
        fitness: `Your average daily load over about the last ${days.fitnessDays} days: what your body is used to. It rises and falls slowly.`,
        fatigue: `Your average daily load over about the last ${days.fatigueDays} days: what you still carry. It moves quickly.`,
        form: "Fitness minus fatigue. Above zero you're fresher than usual, below zero you're training more than you're used to.",
        ramp: "How much fitness changed in the last 7 days: how fast your training is building up or easing off.",
    };
}

export function rampNote(ramp: number): string {
    const r = Math.round(ramp);
    return r > 0 ? "building up" : r < 0 ? "easing off" : "holding steady";
}

/** "4 of 20 sessions have no load: 3 not rated, 1 without a time." Null when nothing is missing. */
export function coverageNote(c: LoadCoverage): string | null {
    const missing = c.notRated + c.noLength;
    if (missing === 0) return null;
    const why = [c.notRated > 0 && `${c.notRated} not rated`, c.noLength > 0 && `${c.noLength} without a time`].filter(Boolean).join(", ");
    const percent = Math.round(((c.sessions - missing) / c.sessions) * 100);
    return `${missing} of ${plural(c.sessions, "session")} ${missing === 1 ? "has" : "have"} no load (${why}), so the chart covers ${percent}%. `
        + "Days with only such sessions are skipped, not counted as rest.";
}

export function estimateNote(c: LoadCoverage, minutesPerSet: number): string | null {
    if (c.estimatedLength === 0) return null;
    return `Strength sessions don't record how long they took, so the length of ${plural(c.estimatedLength, "session")} is estimated at ${minutesPerSet} minutes a set.`;
}

export const buildingNote = (dataDays: number) =>
    `Fitness is still building: ${dataDays} of ${BUILDING_DAYS} days of data. Form shows after four weeks.`;
