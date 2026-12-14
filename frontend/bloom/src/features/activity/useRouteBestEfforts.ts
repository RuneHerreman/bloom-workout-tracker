import { useEffect, useState } from "react";
import type { BestEffort } from "./bestEfforts.ts";
import { getRouteBestEfforts } from "./bestEffortsApi.ts";

/**
 * The best efforts of an activity, loaded beside the streams. `null` while loading or when they can't be loaded
 * (the section is then left out: best efforts are an extra, never a reason to fail the page); `[]` when there are none.
 */
export function useRouteBestEfforts(workoutId: string, exercise?: number): BestEffort[] | null {
    const key = `${workoutId}:${exercise ?? ""}`;
    const [state, setState] = useState<{ key: string; efforts: BestEffort[] } | null>(null);
    useEffect(() => {
        let alive = true;
        getRouteBestEfforts(workoutId, exercise).then(
            efforts => { if (alive) setState({ key, efforts }); },
            () => { if (alive) setState(null); },
        );
        return () => { alive = false; };
    }, [workoutId, exercise, key]);
    return state?.key === key ? state.efforts : null;
}
