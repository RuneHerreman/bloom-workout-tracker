// The calendar heatmap of the year in review: one column per week (Monday first), one row per weekday.

import type { YearActiveDay } from "../../assets/js/data/apiTypes.ts";

export interface HeatCell {
    /** yyyy-MM-dd, or null for the padding before 1 January and after 31 December. */
    date: string | null;
    sessions: number;
    /** 0 = no workout, 1 = one, 2 = two, 3 = three or more. -1 for padding. */
    level: -1 | 0 | 1 | 2 | 3;
}

export interface Heatmap {
    /** weeks[w][d], d = 0 for Monday. */
    weeks: HeatCell[][];
    /** The column each month's first day is in. */
    months: { month: number; week: number }[];
}

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (ms: number) => {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export function buildHeatmap(year: number, activeDays: YearActiveDay[]): Heatmap {
    const sessions = new Map(activeDays.map(d => [d.date, d.sessions]));
    const first = Date.UTC(year, 0, 1);
    const last = Date.UTC(year, 11, 31);
    const offset = (new Date(first).getUTCDay() + 6) % 7;
    const start = first - offset * DAY;

    const weeks: HeatCell[][] = [];
    const months: Heatmap["months"] = [];
    for (let w = 0; start + w * 7 * DAY <= last; w++) {
        const column: HeatCell[] = [];
        for (let d = 0; d < 7; d++) {
            const ms = start + (w * 7 + d) * DAY;
            if (ms < first || ms > last) {
                column.push({ date: null, sessions: 0, level: -1 });
                continue;
            }
            const date = isoDate(ms);
            const n = sessions.get(date) ?? 0;
            column.push({ date, sessions: n, level: Math.min(3, n) as HeatCell["level"] });
            if (new Date(ms).getUTCDate() === 1) months.push({ month: new Date(ms).getUTCMonth() + 1, week: w });
        }
        weeks.push(column);
    }
    return { weeks, months };
}
