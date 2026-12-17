import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";
// Weeks for the weekly review: Monday to Sunday in the user's local time, addressed in the URL
// as an ISO week ("2026-W11"). A plain date ("2026-03-12") opens the week it falls in.

const DAY = 86_400_000;

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

const pad = (n: number) => String(n).padStart(2, "0");

/** yyyy-MM-dd in local time, as the API takes dates. */
export const toIsoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function parseIsoDate(s: string): Date | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return toIsoDate(d) === s ? d : null;
}

/** ISO 8601 week id of the week starting on `monday`, e.g. "2026-W11". */
export function isoWeekId(monday: Date): string {
    const thursday = addDays(monday, 3);
    const year = thursday.getFullYear();
    const firstMonday = startOfWeek(new Date(year, 0, 4));
    const week = Math.round((monday.getTime() - firstMonday.getTime()) / (7 * DAY)) + 1;
    return `${year}-W${pad(week)}`;
}

/** The Monday of the week a URL parameter names: "2026-W11", a date in that week, or nothing (this week). Never in the future. */
export function weekFromParam(param: string | undefined, now: Date = new Date()): Date {
    const current = startOfWeek(now);
    const picked = parse(param);
    return picked && picked.getTime() < current.getTime() ? picked : current;
}

function parse(param: string | undefined): Date | null {
    if (!param) return null;
    const iso = /^(\d{4})-W(\d{2})$/i.exec(param);
    if (iso) {
        const monday = addDays(startOfWeek(new Date(Number(iso[1]), 0, 4)), (Number(iso[2]) - 1) * 7);
        return isoWeekId(monday) === `${iso[1]}-W${iso[2]}` ? monday : null;
    }
    const date = parseIsoDate(param);
    return date ? startOfWeek(date) : null;
}

const day = (d: Date) => d.toLocaleDateString(locale(), { day: "numeric" });
const dayMonth = (d: Date) => d.toLocaleDateString(locale(), { day: "numeric", month: "short" });

/** "9–15 Mar 2026", "30 Mar – 5 Apr 2026" or "29 Dec 2025 – 4 Jan 2026". */
export function formatWeekRange(monday: Date): string {
    const sunday = addDays(monday, 6);
    const year = sunday.getFullYear();
    if (monday.getFullYear() !== year) return `${dayMonth(monday)} ${monday.getFullYear()} – ${dayMonth(sunday)} ${year}`;
    if (monday.getMonth() === sunday.getMonth()) return `${day(monday)}–${dayMonth(sunday)} ${year}`;
    return `${dayMonth(monday)} – ${dayMonth(sunday)} ${year}`;
}

/** "This week", "Last week" or "Week 11". */
export function weekName(monday: Date, now: Date = new Date()): string {
    const weeksAgo = Math.round((startOfWeek(now).getTime() - monday.getTime()) / (7 * DAY));
    if (weeksAgo === 0) return t("This week");
    if (weeksAgo === 1) return t("Last week");
    return t("Week {value}", { value: Number(isoWeekId(monday).slice(-2)) });
}
