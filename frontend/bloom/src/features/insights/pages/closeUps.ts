import type { CloseUp } from "../metric/model.ts";

/** The API's detail: one value per this many seconds. */
const DETAIL_S = 5;

/** One bpm per `each` values: their average, null where none was measured. */
export function averageEvery(detail: (number | null)[], each: number): (number | null)[] {
    const out: (number | null)[] = [];
    for (let i = 0; i < detail.length; i += each) {
        const measured = detail.slice(i, i + each).filter((v): v is number => v != null);
        out.push(measured.length ? Math.round(measured.reduce((a, b) => a + b, 0) / measured.length) : null);
    }
    return out;
}

/**
 * A day of heart rate closer up than its five-minute slots: per minute from four hours down, every reading from half an
 * hour down. A source that measures once a minute stops at the minutes.
 */
export function heartRateCloseUps(detail: (number | null)[], slotMinutes: number, headline: (t: number, bpm: number | null) => ReturnType<CloseUp["pointHeadline"]>): CloseUp[] {
    const level = (values: (number | null)[], seconds: number, upToMinutes: number, tickSteps: number[]): CloseUp => {
        const per = (slotMinutes * 60) / seconds;
        return {
            per, upTo: upToMinutes / slotMinutes, tickSteps,
            // Watches skip a beat now and then: only two minutes without a reading breaks the line.
            bridge: 120 / seconds,
            points: values.map((v, i) => ({ t: i / per, values: { v } })),
            pointHeadline: i => headline(i / per, values[i]),
        };
    };
    const minutes = averageEvery(detail, 60 / DETAIL_S);
    const count = (values: (number | null)[]) => values.reduce<number>((n, v) => n + (v == null ? 0 : 1), 0);
    const perMinute = level(minutes, 60, 240, [5, 10, 15, 30, 60]);
    return count(detail) > count(minutes) * 1.5 ? [perMinute, level(detail, DETAIL_S, 30, [12, 24, 60, 120])] : [perMinute];
}
