import { localToday } from "../body/api.ts";

/** The day `ahead` days from today, as yyyy-MM-dd. */
export function dayFrom(ahead: number, now = new Date()): string {
    return localToday(new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead));
}
