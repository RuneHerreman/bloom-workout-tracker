import { formatTime } from "../goals/goalText.ts";
import { bucketStart, bucketStarts, nextBucket, type Bucket, type RangeKey } from "../insights/range.ts";
import type { CriticalSpeedComparison, CriticalSpeedData, CriticalSpeedOutput, LiftPredictionData, LiftPredictionDay, RacePredictionData, RacePredictionsData } from "./api.ts";
import {t} from "../../i18n/index.ts";

// Predictions in words and as chart points: pure, so tested (predictionText.test.ts).

const num = (v: number) => v.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/** Under a race: its range and what it's from, or why there's no time. */
export function raceDetail(r: RacePredictionData): string {
    if (r.seconds == null || r.fastSeconds == null || r.slowSeconds == null) return t("Too far to say. Run a {value} first.", { value: r.neededLabel?.toLowerCase() ?? t("longer effort") });
    return t("{value}–{value2} · from your {value3} in {value4}", { value: formatTime(r.fastSeconds), value2: formatTime(r.slowSeconds), value3: r.fromLabel.toLowerCase(), value4: formatTime(r.fromSeconds) });
}

/** Where the times come from and how far to trust them. */
export function raceNote(p: RacePredictionsData): string {
    const how = p.personal
        ? t("Riegel's formula, fitted to your own times (exponent {value}).", { value: p.exponent.toFixed(2) })
        : t("Riegel's formula with the population default (exponent {value}), until there are two distances of your own to fit it to.", { value: p.exponent.toFixed(2) });
    const check = p.typicalErrorPct == null
        ? t("There are too few records of yours to check it against yet.")
        : t("For {checks} of your own records it was typically {value}% off.", { checks: p.checks, value: num(p.typicalErrorPct) });
    return `${how} ${check}`;
}

/** What the projection of a lift is and how far to trust it. */
export function liftNote(p: LiftPredictionData): string {
    const what = t("Where your last 12 weeks point; 8 in 10 sessions should land in the band.");
    const check = p.typicalErrorKg == null
        ? t("There's too little history to check it against yet.")
        : t("Checked on your own past, 4 weeks ahead: typically {value} kg ({value2}%) off.", { value: num(p.typicalErrorKg), value2: num(p.typicalErrorPct ?? 0) });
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

/** A pace as m:ss per kilometre. */
export const paceText = (secondsPerKm: number) => t("{value} /km", { value: formatTime(secondsPerKm) });

/** Under the pace: the range when there is one, and how many efforts it is from. */
export function csDetail(d: CriticalSpeedData, efforts: number): string {
    const from = t("from your best {count} efforts of 2 to 15 minutes", { count: efforts });
    return d.fastSecondsPerKm != null && d.slowSecondsPerKm != null
        ? `${formatTime(d.fastSecondsPerKm)}–${formatTime(d.slowSecondsPerKm)} /km · ${from}`
        : from;
}

/** What is missing when there is no critical speed. */
export function csGap(gap: NonNullable<CriticalSpeedOutput["gap"]>): string {
    switch (gap) {
        case "NeedsEfforts": return t("Needs best efforts of 2 to 15 minutes from two different runs in the last 12 weeks, such as a hard 1 km, 1 mile or 3 km.");
        case "NeedsSpread": return t("Needs one effort at least twice as long as the shortest. Add a longer one, such as a hard 3 km next to a 1 km.");
        case "NoFit": return t("Your best efforts don't fit the model yet: they're all at about the same pace. A hard short one and a hard longer one would.");
    }
}

/** Provisional, or how steady the fit is. */
export function csNote(d: CriticalSpeedData): string {
    return d.stdErrPct == null
        ? t("Provisional: two efforts fit any line exactly, so there's no error to measure. A third effort would show how steady it is.")
        : d.provisional && d.stdErrPct <= 2
            ? t("Provisional: D′ comes out at {value} m, and runners mostly have 50 to 500 m. Some of these efforts probably weren't all-out.", { value: Math.round(d.dPrimeM) })
        : d.provisional
            ? t("Provisional: the fit is off by {value}% (the standard error of critical speed), more than the 2% it takes to lean on it.", { value: d.stdErrPct })
            : t("The fit is steady: critical speed is off by about {value}%.", { value: d.stdErrPct });
}

/** How critical speed and Riegel compared on this person's own records. */
export function csComparison(c: CriticalSpeedComparison): string {
    const verdict = c.better === "Equal" ? t("about equally well") : c.better === "CriticalSpeed" ? t("critical speed did better") : t("Riegel did better");
    return t("{label}: critical speed {value}% off, Riegel {value2}% off over {checks} of your records, so {verdict}.", { label: c.label, value: c.csMissPct, value2: c.riegelMissPct, checks: c.checks, verdict });
}
