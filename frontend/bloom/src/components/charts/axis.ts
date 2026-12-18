import { locale } from "../../i18n/index.ts";
// Axis maths for the chart kit: clean value ticks and date ticks.

const DAY = 86_400_000;

/** Rounds the value range out to 1/2/2.5/5 × 10ⁿ steps so ticks read 60, 80, 100… Handles negatives (energy balance). */
export function niceScale(min: number, max: number, count = 4): { lo: number; hi: number; ticks: number[] } {
    if (min === max) { min -= 1; max += 1; }
    const raw = Math.max((max - min) / count, 1e-6);
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? 10 * mag;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks: number[] = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
    return { lo, hi, ticks };
}

/** About `count` date ticks inside [from, to]: on days or Mondays for short spans, on the 1st of months for long ones. */
export function dateTicks(from: number, to: number, count = 5): number[] {
    const span = to - from;
    const ticks: number[] = [];
    if (span <= 100 * DAY) {
        const stepDays = [1, 2, 7, 14, 21, 28].find(s => span / (s * DAY) <= count) ?? 28;
        const start = new Date(from);
        start.setHours(0, 0, 0, 0);
        if (stepDays >= 7) start.setDate(start.getDate() + ((8 - start.getDay()) % 7)); // next Monday
        for (let d = start; d.getTime() <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + stepDays))
            if (d.getTime() >= from) ticks.push(d.getTime());
    } else {
        const months = [1, 2, 3, 6, 12, 24].find(m => span / (m * 30.44 * DAY) <= count) ?? 24;
        const first = new Date(from);
        for (let d = new Date(first.getFullYear(), first.getMonth() + 1, 1); d.getTime() <= to; d = new Date(d.getFullYear(), d.getMonth() + months, 1))
            ticks.push(d.getTime());
    }
    return ticks;
}

/** A label every so many of `count` points, at most five: steps that land on round times for five-minute slots (15 min, 1 h, 6 h). */
export function tickStep(count: number, most = 5): number {
    const steps = [1, 2, 3, 6, 12, 24, 36, 72, 144];
    return steps.find(s => count / s <= most) ?? Math.ceil(count / most);
}

/** "8 Dec" for short spans, "Dec" for long ones, with the year on the first tick of a year: "Jan ’26". */
export function dateTickLabel(t: number, prev: number | undefined, span: number): string {
    const d = new Date(t);
    if (span <= 100 * DAY) return d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
    const month = d.toLocaleDateString(locale(), { month: "short" });
    const yearChanged = prev === undefined ? span > 330 * DAY : new Date(prev).getFullYear() !== d.getFullYear();
    return yearChanged ? `${month} ’${String(d.getFullYear()).slice(2)}` : month;
}

/** Axis numbers: full under 10,000, compact above (12K, 1.2M). */
export function compactNumber(v: number): string {
    const a = Math.abs(v);
    if (a >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
    if (a >= 10_000) return `${+(v / 1000).toFixed(0)}K`;
    return v.toLocaleString("en-US", { maximumFractionDigits: a < 10 ? 1 : 0 });
}
