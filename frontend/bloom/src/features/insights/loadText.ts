// The words around the training load chart. The ramp only says how fast load is changing: the evidence doesn't support
// reading an injury risk from it (Impellizzeri et al. 2020), so no text here may.

import type { LoadCoverage, TrainingLoadData } from "./api.ts";
import {t, tn} from "../../i18n/index.ts";

/** Four weeks of data before form means something; the API's `building` uses the same number. */
export const BUILDING_DAYS = 28;

export const signed = (v: number) => {
    const r = Math.round(v);
    return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : "0";
};

/** What each line and bar means, for the hints next to the numbers and the methods page. */
export function explain(days: Pick<TrainingLoadData, "fitnessDays" | "fatigueDays">) {
    return {
        load: t("How hard a day was: your effort rating (0–10) × minutes, added up over its sessions."),
        fitness: t("Your average daily load over about the last {fitnessDays} days: what your body is used to. It rises and falls slowly.", { fitnessDays: days.fitnessDays }),
        fatigue: t("Your average daily load over about the last {fatigueDays} days: what you still carry. It moves quickly.", { fatigueDays: days.fatigueDays }),
        form: t("Fitness minus fatigue. Above zero you're fresher than usual, below zero you're training more than you're used to."),
        ramp: t("How much fitness changed in the last 7 days: how fast your training is building up or easing off."),
    };
}

export function rampNote(ramp: number): string {
    const r = Math.round(ramp);
    return r > 0 ? t("building up") : r < 0 ? t("easing off") : t("holding steady");
}

/** "4 of 20 sessions have no load: 3 not rated, 1 without a time." Null when nothing is missing. */
export function coverageNote(c: LoadCoverage): string | null {
    const missing = c.notRated + c.noLength;
    if (missing === 0) return null;
    const why = [c.notRated > 0 && t("{notRated} not rated", { notRated: c.notRated }), c.noLength > 0 && t("{noLength} without a time", { noLength: c.noLength })].filter(Boolean).join(", ");
    const percent = Math.round(((c.sessions - missing) / c.sessions) * 100);
    return (c.sessions === 1 ? t("{missing} of {sessions} session has no load ({why}), so the chart covers {percent}%.", { missing, sessions: c.sessions, why, percent })
        : missing === 1 ? t("{missing} of {sessions} sessions has no load ({why}), so the chart covers {percent}%.", { missing, sessions: c.sessions, why, percent }) : t("{missing} of {sessions} sessions have no load ({why}), so the chart covers {percent}%.", { missing, sessions: c.sessions, why, percent })) + " "
        + t("Days with only such sessions are skipped, not counted as rest.");
}

export function estimateNote(c: LoadCoverage, minutesPerSet: number): string | null {
    if (c.estimatedLength === 0) return null;
    return tn(c.estimatedLength, "{count} strength session without a recorded length: estimated at {minutes} minutes a set.", "{count} strength sessions without a recorded length: estimated at {minutes} minutes a set.").replace("{minutes}", String(minutesPerSet));
}

/** Everyday activity nobody rated: how hard it was comes from its heart rate. */
export function everydayNote(c: LoadCoverage): string | null {
    if (c.estimatedEffort === 0) return null;
    return tn(c.estimatedEffort, "{count} everyday activity without a rating: effort estimated from its heart rate.", "{count} everyday activities without a rating: effort estimated from their heart rate.");
}

export const buildingNote = (dataDays: number) =>
    t("Fitness is still building: {dataDays} of {BUILDING_DAYS} days of data. Form shows after four weeks.", { dataDays, BUILDING_DAYS });
