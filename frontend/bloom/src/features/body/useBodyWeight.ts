import { useCallback, useEffect, useState } from "react";
import { getMe } from "../auth/api.ts";
import { bodyWeightOn } from "../../utils/bodyweight.ts";
import { localDay } from "../../utils/localDay.ts";
import { getBody, peekBody, type BodyEntry } from "./api.ts";

/** What you weighed when a session was logged (an ISO time); null while that's unknown, such as offline. */
export function useBodyWeight(): (loggedAt: string) => number | null {
    const [weighIns, setWeighIns] = useState<BodyEntry[]>(() => peekBody() ?? []);
    const [profileKg, setProfileKg] = useState<number | null>(null);

    useEffect(() => {
        let gone = false;
        getBody().then(b => { if (!gone) setWeighIns(b); }, () => { /* the profile's weight will do */ });
        getMe().then(me => { if (!gone) setProfileKg(me.weight); }, () => { /* unknown */ });
        return () => { gone = true; };
    }, []);

    // Days are the person's own days, as on the server.
    return useCallback(loggedAt => bodyWeightOn(weighIns, localDay(loggedAt), profileKg), [weighIns, profileKg]);
}
