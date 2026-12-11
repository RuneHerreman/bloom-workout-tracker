import { formatTime } from "../goals/goalText.ts";
import { bucketStart, bucketStarts, nextBucket, type Bucket, type RangeKey } from "../insights/range.ts";
import type { LiftPredictionData, LiftPredictionDay, RacePredictionData, RacePredictionsData } from "./api.ts";

// Predictions in words and as chart points: pure, so tested (predictionText.test.ts).

const num = (v: number) => v.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/** Under a race: its range and what it's from, or why there's no time. */
export function raceDetail(r: RacePredictionData): string {
    if (r.seconds == null || r.fastSeconds == null || r.slowSeconds == null) return `Too far to say. Run a ${r.neededLabel?.toLowerCase() ?? "longer effort"} first.`;
    return `${formatTime(r.fastSeconds)}–${formatTime(r.slowSeconds)} · from your ${r.fromLabel.toLowerCase()} in ${formatTime(r.fromSeconds)}`;
}

/** Where the times come from and how far to trust them. */
export function raceNote(p: RacePredictionsData): string {
    const how = p.personal
        ? `Riegel's formula, fitted to your own times (exponent ${p.exponent.toFixed(2)}).`
        : `Riegel's formula with the population default (exponent ${p.exponent.toFixed(2)}), until there are two distances of your own to fit it to.`;
    const check = p.typicalErrorPct == null
        ? "There are too few records of yours to check it against yet."
        : `For ${p.checks} of your own records it was typically ${num(p.typicalErrorPct)}% off.`;
    return `${how} ${check}`;
}

/** What the projection of a lift is and how far to trust it. */
export function liftNote(p: LiftPredictionData): string {
    const what = "Where your last 12 weeks point; 8 in 10 sessions should land in the band.";
    const check = p.typicalErrorKg == null
        ? "There's too little history to check it against yet."
        : `Checked on your own past, 4 weeks ahead: typically ${num(p.typicalErrorKg)} kg (${num(p.typicalErrorPct ?? 0)}%) off.`;
    return `${what} ${check}`;
}

export const kgRange = (d: LiftPredictionDay) => `${num(d.lowKg)}–${num(d.highKg)} kg`;

/** A short range doesn't get squeezed by twelve weeks of future. */
const AHEAD_DAYS: Partial<Record<RangeKey, number>> = { "1W": 7, "1M": 28 };

/** The projection per bucket: one for the bucket today is in, then the future ones (at their first day). */
export function projectionPoints(p: LiftPredictionData, today: string, bucket: Bucket, range: RangeKey): { start: string; day: LiftPredictionDay }[] {
    const days = p.days.filter(d => d.date >= today).slice(0, (AHEAD_DAYS[range] ?? p.days.length - 1) + 1);
    if (days.length === 0) return [];
    const now = bucketStart(today, bucket), byDate = new Map(days.map(d => [d.date, d]));
    const ahead = bucketStarts(nextBucket(now, bucket), days[days.length - 1].date, bucket)
        .flatMap(start => (byDate.has(start) ? [{ start, day: byDate.get(start)! }] : []));
    return [{ start: now, day: days[0] }, ...ahead];
}
