import { locale } from "../../i18n/index.ts";
// Axis maths for the chart kit: clean value ticks and date ticks.

const DAY = 86_400_000;

/** Value ticks people count in (1, 2, 5 × 10ⁿ), at most six, inside a range that keeps close to the data: no empty bands. */
export function niceScale(min: number, max: number, count = 4): { lo: number; hi: number; ticks: number[] } {
    if (min === max) { min -= 1; max += 1; }
    const raw = Math.max((max - min) / (count + 1.25), 1e-6);
    const mag = 10 ** Math.floor(Math.log10(raw) + 1e-9);
    const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw - 1e-9) ?? 10 * mag;
    const ticks: number[] = [];
    for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++) ticks.push(Math.round(k * step * 1000) / 1000 || 0); // || 0: never "-0"
    return { lo: min, hi: max, ticks };
}

const CLOCK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14_400];

/** The same for minutes shown as a time (22:45): steps of 5, 10, 15, 30 seconds, whole minutes, quarters and hours. */
export function clockScale(min: number, max: number): { lo: number; hi: number; ticks: number[] } {
    if (min === max) { min -= 1; max += 1; }
    const lo = min * 60, hi = max * 60;
    const step = CLOCK_STEPS.find(s => (hi - lo) / s <= 5.25) ?? 14_400;
    const ticks: number[] = [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi; k++) ticks.push((k * step) / 60);
    return { lo: min, hi: max, ticks };
}

/** Kilos in tonnes, "500 t". */
export const weightLabel = (kg: number) => (kg ? `${(kg / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} t` : "0");

/** Minutes as "22:45", or "1:05:00" from an hour up. */
export function clockLabel(minutes: number): string {
    const s = Math.round(minutes * 60), pad = (n: number) => String(n).padStart(2, "0");
    return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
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
export function tickStep(count: number, most = 5, steps: number[] = [1, 2, 3, 6, 12, 24, 36, 72, 144]): number {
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

/** Axis numbers: full under 10,000, compact above (12K, 1.2M). `step` between the ticks decides the decimals, so no two read the same. */
export function compactNumber(v: number, step?: number): string {
    const a = Math.abs(v);
    if (a >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
    if (a >= 10_000) return `${+(v / 1000).toFixed(step != null && step < 1000 ? 1 : 0)}K`;
    const decimals = step == null ? (a < 10 ? 1 : 0) : Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    return v.toLocaleString("en-US", { maximumFractionDigits: decimals });
}

/** Half a character of an axis label, in the chart's own units. */
const HALF_CHAR = 3.1;

/**
 * Date labels centred under their moment; near an edge they line up with it, so nothing sticks out of the card's text.
 * One that would run into the label before it is left out (a narrow phone).
 */
export function placeLabels(ticks: { x: number; label: string }[], right: number): { x: number; label: string; anchor: "start" | "middle" | "end" }[] {
    const placed: { x: number; label: string; anchor: "start" | "middle" | "end"; to: number }[] = [];
    for (const { x, label } of ticks) {
        const half = label.length * HALF_CHAR;
        const spot = x - half < 0 ? { x: 0, anchor: "start" as const, from: 0 }
            : x + half > right + 4 ? { x: right, anchor: "end" as const, from: right - 2 * half }
            : { x, anchor: "middle" as const, from: x - half };
        const before = placed.at(-1);
        if (before && spot.from < before.to) continue;
        placed.push({ x: spot.x, anchor: spot.anchor, label, to: spot.from + 2 * half });
    }
    return placed.map(({ x, label, anchor }) => ({ x, label, anchor }));
}
