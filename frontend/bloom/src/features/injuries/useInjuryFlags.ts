import { useMemo } from "react";
import { localToday } from "../body/api.ts";
import { peekExercises, searchExercises } from "../exercises/api.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { useLoggedExerciseUsage } from "../templates/hooks/useLoggedExerciseUsage.ts";
import { useInjuries } from "./api.ts";
import { goodSwap, injuriesOf, injuryName, notAsSwap } from "./injuries.ts";

export interface InjuryFlagData {
    /** The injury (or injuries) it is on the list of: "Shoulder, left". */
    label: string;
    /** The closest exercise that isn't affected; null when nothing is close. */
    swap: string | null;
}

/** The exercises of one workout that an injury says to avoid that day, by exercise id. */
export function useInjuryFlags(present: readonly string[], day: string = localToday()): ReadonlyMap<string, InjuryFlagData> {
    const injuries = useInjuries();
    const usage = useLoggedExerciseUsage();
    const affected = present.filter(id => injuriesOf(injuries, id, day).length > 0);
    const exercises = useLoad(affected.length > 0 ? "exercises" : null, () => searchExercises(), peekExercises).data;
    const key = present.join();
    return useMemo(() => {
        const ids = key ? key.split(",") : [];
        const no = notAsSwap(injuries, day);
        ids.forEach(id => no.add(id));
        return new Map(ids.flatMap(id => {
            const why = injuriesOf(injuries, id, day);
            if (why.length === 0) return [];
            const exercise = exercises?.find(e => e.id === id);
            const swap = exercise ? goodSwap(exercise, exercises!, no, usage.counts)?.name ?? null : null;
            return [[id, { label: why.map(injuryName).join(" · "), swap }] as const];
        }));
    }, [injuries, key, day, exercises, usage]);
}
