/** When a session started and finished. The server drops the pair when the length is implausible, and so does this. */
export interface SessionTimes {
    startedAt?: string | null;
    endedAt?: string | null;
}

const MIN_MINUTES = 5;
const MAX_MINUTES = 4 * 60;

/** The times to keep for a session: none when it lasted under 5 minutes or over 4 hours. */
export function sessionTimes(start: string, end: string): SessionTimes {
    const minutes = (Date.parse(end) - Date.parse(start)) / 60_000;
    return minutes >= MIN_MINUTES && minutes <= MAX_MINUTES ? { startedAt: start, endedAt: end } : { startedAt: null, endedAt: null };
}

/** The recorded length in whole minutes; null when there is none. */
export function sessionMinutes({ startedAt, endedAt }: SessionTimes): number | null {
    return startedAt && endedAt ? Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60_000) : null;
}

/** The times after the length was typed in: it starts where the recorded one did, else when it was logged. */
export function withLength(startedAt: string | null | undefined, loggedAt: string, minutes: number): SessionTimes {
    const start = startedAt ?? loggedAt;
    return sessionTimes(start, new Date(Date.parse(start) + minutes * 60_000).toISOString());
}
