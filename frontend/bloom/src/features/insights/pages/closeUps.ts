import type { CloseUp } from "../metric/model.ts";

/** The API's detail: one value per this many seconds. */
export const DETAIL_S = 5;

/** One bpm per `each` values: their average, null where none was measured. Not rounded, or a line through them moves in steps. */
export function averageEvery(detail: (number | null)[], each: number): (number | null)[] {
    const out: (number | null)[] = [];
    for (let i = 0; i < detail.length; i += each) {
        const measured = detail.slice(i, i + each).filter((v): v is number => v != null);
        out.push(measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : null);
    }
    return out;
}

/** The lowest and highest of every `each` values: what their average hides. */
export function extremesEvery(detail: (number | null)[], each: number): ({ low: number; high: number } | null)[] {
    const out: ({ low: number; high: number } | null)[] = [];
    for (let i = 0; i < detail.length; i += each) {
        const measured = detail.slice(i, i + each).filter((v): v is number => v != null);
        out.push(measured.length ? { low: Math.min(...measured), high: Math.max(...measured) } : null);
    }
    return out;
}

/** A reading less than this far from what's around it never stands out. */
const STANDS_OUT_BPM = 10;
/** What's usual is taken from this many values on either side. */
const AROUND = 12;

/**
 * The averages, but where the lowest or highest reading stands out from the averages before and after it (a short dip), that
 * reading: one line that loses none. How far is far enough follows the readings around it:
 * a restless afternoon keeps its calm line, and a small dip in a quiet night still shows.
 */
export function throughStandouts(averages: (number | null)[], between: ReturnType<typeof extremesEvery>): (number | null)[] {
    const spread = averages.map((v, i) => (v == null || !between[i] ? null : Math.max(v - between[i].low, between[i].high - v)));
    const farEnough = (i: number) => {
        const usual = spread.slice(Math.max(0, i - AROUND), i + AROUND + 1).filter((d): d is number => d != null).sort((a, b) => a - b);
        return Math.max(STANDS_OUT_BPM, 3 * usual[Math.floor(usual.length / 2)]);
    };
    return averages.map((v, i) => {
        const here = between[i];
        if (v == null || !here) return v;
        const beside = [averages[i - 1], averages[i + 1]].filter((b): b is number => b != null);
        if (!beside.length) return v;
        const dip = Math.min(...beside) - here.low, peak = here.high - Math.max(...beside);
        return Math.max(dip, peak) < farEnough(i) ? v : dip >= peak ? here.low : here.high;
    });
}

/**
 * A day of heart rate closer up than its five-minute slots: per minute from four hours down, every reading from an hour
 * down. A source that measures once a minute stops at the minutes.
 */
export function heartRateCloseUps(detail: (number | null)[], slotMinutes: number, headline: (t: number, bpm: number | null, between?: { low: number; high: number } | null) => ReturnType<CloseUp["pointHeadline"]>): CloseUp[] {
    const level = (values: (number | null)[], seconds: number, upToMinutes: number, tickSteps: number[], between: ReturnType<typeof extremesEvery> = []): CloseUp => {
        const per = (slotMinutes * 60) / seconds;
        return {
            per, upTo: upToMinutes / slotMinutes, tickSteps,
            // Watches skip a beat now and then: only two minutes without a reading breaks the line.
            bridge: 120 / seconds,
            points: values.map((v, i) => ({ t: i / per, values: { v } })),
            pointHeadline: i => headline(i / per, values[i], between[i]),
        };
    };
    const minutes = averageEvery(detail, 60 / DETAIL_S);
    const count = (values: (number | null)[]) => values.reduce<number>((n, v) => n + (v == null ? 0 : 1), 0);
    const around = extremesEvery(detail, 60 / DETAIL_S);
    const perMinute = level(throughStandouts(minutes, around), 60, 240, [5, 10, 15, 30, 60], around);
    return count(detail) > count(minutes) * 1.5 ? [perMinute, level(detail, DETAIL_S, 60, [12, 24, 60, 120])] : [perMinute];
}
