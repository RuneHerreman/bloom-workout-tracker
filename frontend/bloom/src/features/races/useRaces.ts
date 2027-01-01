import { useCallback, useEffect, useState } from "react";
import { getCardioFuel, type CardioFuel } from "../cardio-fuel/api.ts";

/** The races (they're kept with Cardio fuel), the gut limit and what was eaten; `setFuel` takes a write's answer. */
export function useRaces() {
    const [fuel, setFuel] = useState<CardioFuel | null>(null);
    const [failed, setFailed] = useState(false);
    const load = useCallback(() => { getCardioFuel().then(setFuel, () => setFailed(true)); }, []);
    useEffect(load, [load]);
    return { fuel, setFuel, failed, retry: () => { setFailed(false); load(); } };
}
