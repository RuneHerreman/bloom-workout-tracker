import { useEffect, useState } from "react";
import { localToday } from "../../body/api.ts";
import { projectWeight } from "../../food/api.ts";

const DEBOUNCE_MS = 400;

/** How many kg either side of the plan is likely, by week from today: how much your own numbers have scattered. `waiting` until the first answer; after that the last one stays until the next. */
export function usePlanSpread(kcal: number | null, weeks: number): { spread?: number[]; waiting: boolean } {
    const [answer, setAnswer] = useState<{ spread?: number[] } | null>(null);
    useEffect(() => {
        if (kcal === null) return;
        let current = true;
        const timer = setTimeout(() => {
            projectWeight({ today: localToday(), intakeKcal: kcal, weeks, training: [] })
                .then(p => { if (current) setAnswer({ spread: p?.weeks.map(w => (w.highKg - w.lowKg) / 2) }); })
                .catch(() => { if (current) setAnswer({}); });
        }, answer ? DEBOUNCE_MS : 0);
        return () => { current = false; clearTimeout(timer); };
        // The first answer comes at once; only changes after it wait.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [kcal, weeks]);
    return { spread: answer?.spread, waiting: kcal !== null && !answer };
}
