import type { LoggedSet } from "./api.ts";
import { setParts } from "./logbookUtils.ts";
import { bodyweightLabel } from "../../utils/bodyweight.ts";
import {t} from "../../i18n/index.ts";

export interface SetGroup {
    /** The first set of the run; the others are equal to it. */
    set: LoggedSet;
    count: number;
}

/**
 * Equal sets in a row count as one. What counts as equal is what you did: type, reps, load, distance, time and the
 * warm-up / drop / failure marker. How close to failure you were (RIR) is left out, so 8 @2 and 8 @1 stay one group.
 */
export function groupSets(sets: LoggedSet[]): SetGroup[] {
    const groups: SetGroup[] = [];
    let lastKey = "";
    for (const set of sets) {
        const key = JSON.stringify([set.type, set.reps, set.weight, set.weightUnit, set.distance, set.distanceUnit, set.duration, set.marker ?? null]);
        const last = groups.at(-1);
        if (last && key === lastKey) last.count++;
        else groups.push({ set, count: 1 });
        lastKey = key;
    }
    return groups;
}

/**
 * One group as the two parts the read view sets in different weights: what was done and with what.
 * Several: `3 × 8` · `· 60 kg`. One set has no "1 ×": `6` · `× 60 kg`. No load: `8 reps`. Cardio: `5.2 km` and its time.
 */
export function describeGroup({ set, count }: SetGroup, bodyweight: boolean): { main: string; side: string } {
    const p = setParts(set);
    if (set.type === "Cardio") {
        const main = [p.value, p.unit].filter(Boolean).join(" ");
        return { main: count > 1 ? `${count} × ${main}` : main, side: p.detail };
    }
    const reps = set.reps != null ? String(set.reps) : "—";
    const load = bodyweight && set.weight != null ? bodyweightLabel(set.weight, set.weightUnit)
        : set.weight != null && set.weight > 0 ? `${p.value} ${p.unit}` : null;
    if (count > 1) return { main: `${count} × ${reps}`, side: load ? `· ${load}` : t("reps") };
    return { main: reps, side: load ? `× ${load}` : t("reps") };
}
