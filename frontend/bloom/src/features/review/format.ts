
import {t} from "../../i18n/index.ts";// Number formatting for the review: counts and averages, deltas against the previous period.

const trim = (n: number, digits: number) => Number(n.toFixed(digits)).toLocaleString("en-GB", { maximumFractionDigits: digits });

/** 3 → "3", 2.5 → "2.5", 1234.56 → "1,234.6". */
export const formatNumber = (n: number, digits = 1) => trim(n, digits);

/** "+3", "−2.5" (a real minus sign) or "0". */
export function signed(n: number, digits = 1): string {
    const entry = trim(Math.abs(n), digits);
    if (Number(entry.replace(/,/g, "")) === 0) return "0";
    return `${n > 0 ? "+" : "−"}${entry}`;
}

/** Change in percent, or undefined when either side has nothing to compare. */
export const percentChange = (now: number, before: number) =>
    now > 0 && before > 0 ? Math.round(((now - before) / before) * 100) : undefined;

/** "5 last week · avg 4.5": what a figure is set against. The average is left out when there's no history behind it. */
export function against(previous: string, average: string | null, previousLabel = t("last week")): string {
    return average === null ? `${previous} ${previousLabel}` : t("{previous} {previousLabel} · avg {average}", { previous, previousLabel, average });
}

/** Tonnes from 10 t up, kilograms below. */
export function formatKg(kg: number): string {
    return kg >= 10_000 ? `${trim(kg / 1000, 1)} t` : `${Math.round(kg).toLocaleString("en-GB")} kg`;
}

/** Minutes as "7 h 30 m". */
export function formatMinutes(minutes: number): string {
    const total = Math.round(minutes);
    const h = Math.floor(total / 60), m = total % 60;
    return h ? `${h} h ${String(m).padStart(2, "0")} m` : `${m} m`;
}
