import { useEffect, useState } from "react";
import { localDay } from "../utils/localDay.ts";

const CHECK_MS = 60_000;
const REFRESH_MS = 10 * 60_000;

/**
 * Today's date for a page that stays open: it moves on at midnight and when you come back to the app. `refresh` goes up
 * then too, and every ten minutes in view, for what depends on the time of day. While `hold` is true nothing moves
 * (a popup open over midnight keeps the day it was opened for).
 */
export function useToday(hold = false): { today: string; refresh: number } {
    const [state, setState] = useState(() => ({ today: localDay(new Date()), refresh: 0 }));
    useEffect(() => {
        if (hold) return;
        let last = Date.now();
        const check = (back: boolean) => {
            if (document.visibilityState !== "visible") return;
            const today = localDay(new Date());
            const due = Date.now() - last >= (back ? CHECK_MS : REFRESH_MS);
            if (due) last = Date.now();
            setState(s => (due || s.today !== today ? { today, refresh: s.refresh + 1 } : s));
        };
        check(false);
        const onVisible = () => check(true);
        const timer = window.setInterval(() => check(false), CHECK_MS);
        document.addEventListener("visibilitychange", onVisible);
        return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
    }, [hold]);
    return state;
}
