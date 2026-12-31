import { useCallback, useEffect, useRef, useState } from "react";
import { getGoogleHealthStatus, type GoogleHealthStatus } from "../google-health/api.ts";
import { getIntervalsIcuStatus, type GetIntervalsIcuStatusResponse } from "../intervals-icu/api.ts";
import { getStravaStatus, type StravaStatus } from "../strava/api.ts";

export interface Apps {
    strava: StravaStatus | null;
    google: GoogleHealthStatus | null;
    intervals: GetIntervalsIcuStatusResponse | null;
}

/** Which apps there are to connect, all at once: the list then stands there whole, instead of growing row by row. */
export function useApps(needed: boolean): { apps: Apps | null; load: () => Promise<void> } {
    const [apps, setApps] = useState<Apps | null>(null);
    const loading = useRef<Promise<void> | null>(null);
    const load = useCallback(() => loading.current ??= Promise.all([
        getStravaStatus().catch(() => null), getGoogleHealthStatus().catch(() => null), getIntervalsIcuStatus().catch(() => null),
    ]).then(([strava, google, intervals]) => setApps({ strava, google, intervals })), []);
    useEffect(() => { if (needed) void load(); }, [needed, load]);
    return { apps, load };
}
