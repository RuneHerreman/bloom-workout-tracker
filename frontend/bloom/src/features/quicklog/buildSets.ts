import { bodyweightLabel } from "../../utils/bodyweight.ts";
import type { LoggedSet } from "../logbook/api.ts";
import { secondsToDuration, type ParsedSet } from "./parse.ts";
import {t} from "../../i18n/index.ts";

export interface SetDefaults {
    weightUnit: string;
    distanceUnit: "km" | "miles" | "meters";
}

export const FALLBACK_DEFAULTS: SetDefaults = { weightUnit: "kg", distanceUnit: "km" };

export interface BuiltSets {
    sets: LoggedSet[];
    /** Why these sets don't fit the exercise ("Running takes distance and time, not reps"); empty when fine. */
    problem: string | null;
}

/**
 * Turns parsed sets into logger sets for an exercise of the given type. Cardio takes distance and
 * duration; strength and plyometric take reps, weight and duration (a plank) but no distance.
 */
export function buildSets(parsed: readonly ParsedSet[], exerciseType: string, defaults: SetDefaults = FALLBACK_DEFAULTS, bodyweight = false): BuiltSets {
    const cardio = exerciseType === "Cardio";
    if (cardio && parsed.some(s => s.reps !== null || s.weight !== null)) {
        return { sets: [], problem: t("This is a cardio exercise: give a distance and/or time (5k 25:30), not reps or weight.") };
    }
    if (!cardio && parsed.some(s => s.distance !== null)) {
        return { sets: [], problem: t("This exercise has no distance: give reps and weight (3x8 80).") };
    }
    if (!bodyweight && parsed.some(s => (s.weight ?? 0) < 0)) {
        return { sets: [], problem: t("Weight can't be below 0 here: only bodyweight exercises take assistance.") };
    }
    const sets = parsed.map((s, i): LoggedSet => ({
        type: exerciseType,
        order: i + 1,
        reps: cardio ? null : s.reps,
        weight: cardio ? null : s.weight,
        weightUnit: cardio ? null : (s.weight === null ? defaults.weightUnit : (s.weightUnit ?? defaults.weightUnit)),
        distance: s.distance,
        distanceUnit: cardio ? (s.distanceUnit ?? defaults.distanceUnit) : null,
        duration: s.durationSeconds === null ? null : secondsToDuration(s.durationSeconds),
        rir: s.rir,
        marker: null,
    }));
    return { sets, problem: null };
}

const trim = (n: number) => String(Number(n.toFixed(2)));
const DURATION_LABEL = (sec: number) => {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60);
    return h ? `${h}h ${m}m` : m ? (s ? `${m}m ${s}s` : `${m}m`) : `${s}s`;
};

/** "8 × 80 kg", "5 km in 25m 30s", "60s @ RIR 2": one line for a set. */
export function describeSet(s: LoggedSet, bodyweight = false): string {
    const parts: string[] = [];
    if (s.reps !== null) parts.push(t("{reps} reps", { reps: s.reps }));
    if (bodyweight) parts.push(`${s.reps !== null ? "× " : ""}${bodyweightLabel(s.weight, s.weightUnit)}`);
    else if (s.weight !== null) parts.push(`${s.reps !== null ? "× " : ""}${trim(s.weight)} ${(s.weightUnit ?? "kg").toLowerCase()}`);
    if (s.distance !== null) parts.push(`${trim(s.distance)} ${(s.distanceUnit ?? "km").toLowerCase()}`);
    if (s.duration) {
        const [h, m, sec] = s.duration.split(":").map(Number);
        parts.push(`${s.distance !== null ? `${t("in")} ` : ""}${DURATION_LABEL(h * 3600 + m * 60 + sec)}`);
    }
    if (s.rir !== null) parts.push(`RIR ${s.rir}`);
    return parts.length ? parts.join(" ") : t("empty set");
}

/** Consecutive identical sets collapse: "3 × 8 reps × 80 kg". */
export function summarizeSets(sets: readonly LoggedSet[], bodyweight = false): string[] {
    const lines: { text: string; count: number }[] = [];
    for (const s of sets) {
        const text = describeSet(s, bodyweight);
        const last = lines.at(-1);
        if (last && last.text === text) last.count++; else lines.push({ text, count: 1 });
    }
    return lines.map(l => (l.count > 1 ? t("{count} sets: {text}", { count: l.count, text: l.text }) : l.text));
}
