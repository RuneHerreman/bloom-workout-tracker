import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import { invalidateMe } from "../auth/api.ts";
import { locale } from "../../i18n/index.ts";
import { localDay } from "../../utils/localDay.ts";

export interface BodyEntry {
    /** yyyy-MM-dd */
    date: string;
    weightKg: number;
    bodyFatPct: number | null;
    source: "Manual" | "Import" | "Signup";
}

export interface LogBodyBody {
    weightKg: number;
    /** A new reading; leave out to keep the day's existing one. */
    bodyFatPct?: number | null;
    clearBodyFat?: boolean;
}



let _bodyCache: Promise<BodyEntry[]> | null = null;

/** The whole body log, oldest first. Cached; logging or deleting refreshes it. */
export function getBody(): Promise<BodyEntry[]> {
    if (!_bodyCache) {
        _bodyCache = remember(fetchFromServer<BodyEntry[]>("body", "GET")
            .catch(e => { _bodyCache = null; throw e; }));
    }
    return _bodyCache;
}

export function peekBody(): BodyEntry[] | undefined {
    return peek(_bodyCache);
}

/** Drop the cached log after something else changed it (an import or its undo). */
export function forgetBody(): void {
    _bodyCache = null;
    invalidateMe();
}

/** Logs (or updates) a day. The latest day is also the profile weight, so that cache goes too. */
export async function logBody(date: string, body: LogBodyBody): Promise<BodyEntry> {
    const entry = await fetchFromServer<BodyEntry>(`body/${date}`, "PUT", body);
    _bodyCache = null;
    invalidateMe();
    return entry;
}

export async function deleteBody(date: string): Promise<void> {
    await fetchFromServer<void>(`body/${date}`, "DELETE");
    _bodyCache = null;
    invalidateMe();
}

/** Today in the viewer's time zone, as yyyy-MM-dd. */
export function localToday(now = new Date()): string {
    return localDay(now);
}

/** "Mon 9 Nov", or with the year when it isn't this year. */
export function formatEntryDate(date: string, now = new Date()): string {
    const [y, m, d] = date.split("-").map(Number);
    const at = new Date(y, m - 1, d);
    return at.toLocaleDateString(locale(), {
        weekday: "short", day: "numeric", month: "short", ...(y !== now.getFullYear() ? { year: "numeric" } : {}),
    });
}

/** How big a weight change has to be to stand out from the day-to-day noise; null threshold: no tag (Insights off, or too few weigh-ins). */
export function getWeightNoise(today: string): Promise<{ thresholdKg: number | null }> {
    return fetchFromServer<{ thresholdKg: number | null }>(`body/noise?today=${today}`, "GET");
}
