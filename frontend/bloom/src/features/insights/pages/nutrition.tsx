import { useMemo } from "react";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { getBody, peekBody } from "../../body/api.ts";
import { getExpenditure, getFoodDays } from "../../food/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import type { FoodDaySummaryData } from "../../food/types.ts";
import { weightTrend } from "../../../utils/bodyMath.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, signed, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { bucketize, bucketLabel, toMs } from "../range.ts";
import type { MetricDef } from "../metrics.ts";
import { avg, dayLabel, fmt, per, perLabel, present, rangeProps, toPoints, usePeriod, type Period } from "./shared.ts";

/** "All" for food: two years back, in calls of at most 400 days. */
const ALL_DAYS = 730;
const CHUNK = 400;
const HIDDEN = "Hidden";

async function foodDays(from: string, to: string): Promise<FoodDaySummaryData[]> {
    const total = Math.round((toMs(to) - toMs(from)) / 86_400_000) + 1;
    const calls: Promise<FoodDaySummaryData[]>[] = [];
    for (let i = 0; i < total; i += CHUNK) calls.push(getFoodDays(shiftDate(from, i), Math.min(CHUNK, total - i)));
    return (await Promise.all(calls)).flat();
}

function useFood(p: Period) {
    const from = p.from ?? shiftDate(p.today, -ALL_DAYS);
    const r = useLoad(`food:${from}:${p.today}`, () => foodDays(from, p.today));
    const logged = useMemo(() => (r.data ?? []).filter(d => d.entries > 0), [r.data]);
    // "All" starts at the first logged day.
    const start = p.from ?? logged[0]?.date ?? p.today;
    return { ...r, logged, start };
}

const emptyFood = "No food logged in this period. Days count once they have an entry.";

/** A day's amount as bars, the target that applied as a line. */
function amountModel(p: Period, r: ReturnType<typeof useFood>, o: {
    pick: (d: FoodDaySummaryData) => number | null;
    target: (d: FoodDaySummaryData) => number | null;
    unit: string; color: string; label: string; digits?: number; hide?: boolean;
}): MetricModel {
    if (!r.data) return { ...loadingModel(p.bucket), loading: r.loading, error: r.error };
    const days = r.logged.filter(d => d.date >= r.start && o.pick(d) != null);
    const b = bucketize(days, d => d.date, o.pick, r.start, p.today, p.bucket);
    const vals = present(days.map(o.pick));
    const mean = avg(vals);
    const lastTarget = [...r.data].reverse().map(o.target).find(t => t != null) ?? null;
    // Only days that had a target count: logging from before you set one isn't a miss.
    const targeted = days.filter(d => o.target(d) != null);
    const near = targeted.filter(d => Math.abs(o.pick(d)! - o.target(d)!) <= 0.1 * o.target(d)!).length;
    const f = (v: number) => (o.hide ? HIDDEN : fmt(v, o.digits ?? 0));
    const unit = o.hide ? undefined : o.unit;
    return {
        loading: false, error: r.error, bucket: p.bucket, hideValues: o.hide,
        empty: days.length ? null : emptyFood,
        starts: b.map(x => x.start),
        points: toPoints(b.map(x => x.start), { v: b.map(x => x.value) }),
        series: [{ key: "v", label: o.label, kind: "bars", color: o.color }],
        target: lastTarget, fromZero: true,
        summary: { label: p.bucket === "Day" ? "Average" : perLabel(p.bucket), value: mean == null ? "–" : f(mean), unit,
            diff: lastTarget ? { label: "Target", value: `${f(lastTarget)}${unit ? ` ${unit}` : ""}`, tone: "neutral" } : null },
        pointHeadline: i => ({ value: b[i].value == null ? "–" : f(b[i].value!), unit }),
        legend: [
            { label: o.label, color: o.color, kind: "bar", note: p.bucket === "Day" ? "Days without entries are left out." : `Averaged over the logged days ${per(p.bucket)}.` },
            ...(lastTarget ? [{ label: "Target", color: "var(--chart-target)", kind: "target" as const, note: "Your current target." }] : []),
        ],
        facts: vals.length ? [
            { label: "Days logged", value: fmt(days.length) },
            ...(targeted.length ? [{ label: "Within 10% of target", value: `${near} of ${targeted.length}` }] : []),
            { label: "Highest", value: `${f(Math.max(...vals))}${unit ? ` ${unit}` : ""}` },
            { label: "Lowest", value: `${f(Math.min(...vals))}${unit ? ` ${unit}` : ""}` },
        ] : [],
        rows: [...days].reverse().map(d => ({ key: d.date, label: dayLabel(d.date), value: `${f(o.pick(d)!)}${unit ? ` ${unit}` : ""}`,
            sub: o.target(d) != null ? `Target ${f(o.target(d)!)}` : undefined })),
    };
}

export function CaloriesMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const hide = usePreferences().preferences.privacy.hideSensitiveNumbers;
    const r = useFood(p);
    const model = amountModel(p, r, { pick: d => d.totals.kcal, target: d => d.targets?.kcal ?? null, unit: "kcal", color: "var(--chart-1)", label: "Calories", hide });
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function ProteinMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const r = useFood(p);
    const model = amountModel(p, r, { pick: d => d.totals.proteinG, target: d => d.targets?.proteinG ?? null, unit: "g", color: "var(--macro-protein)", label: "Protein" });
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function ProteinPerKgMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const r = useFood(p);
    const body = useLoad("body", getBody, peekBody);
    const trendOn = useMemo(() => {
        const sorted = [...(body.data ?? [])].sort((a, b) => a.date.localeCompare(b.date));
        const trend = weightTrend(sorted.map(e => ({ day: Math.round(toMs(e.date) / 86_400_000), kg: e.weightKg })));
        // The trend on a day is the one at the last weigh-in on or before it.
        return (date: string) => { let t: number | null = null; sorted.forEach((e, i) => { if (e.date <= date) t = trend[i]; }); return t ?? (trend.length ? trend[0] : null); };
    }, [body.data]);
    const model = amountModel(p, { ...r, loading: r.loading || body.loading, data: body.data ? r.data : undefined }, {
        pick: d => { const kg = trendOn(d.date); return kg ? d.totals.proteinG / kg : null; },
        target: d => { const kg = trendOn(d.date); return kg && d.targets ? d.targets.proteinG / kg : null; },
        unit: "g/kg", color: "var(--macro-protein)", label: "Protein per kg", digits: 1,
    });
    if (body.data && body.data.length === 0) model.empty = "Log a weigh-in: protein per kg needs your weight.";
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

const MACROS = [
    { key: "protein", label: "Protein", kcal: 4, color: "var(--macro-protein)", pick: (d: FoodDaySummaryData) => d.totals.proteinG },
    { key: "fat", label: "Fat", kcal: 9, color: "var(--macro-fat)", pick: (d: FoodDaySummaryData) => d.totals.fatG },
    { key: "carbs", label: "Carbs", kcal: 4, color: "var(--macro-carbs)", pick: (d: FoodDaySummaryData) => d.totals.carbsG },
] as const;

export function MacrosMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const r = useFood(p);
    const model = useMemo((): MetricModel => {
        if (!r.data) return { ...loadingModel(p.bucket), loading: r.loading, error: r.error };
        const days = r.logged.filter(d => d.date >= r.start);
        const grams = MACROS.map(m => bucketize(days, d => d.date, m.pick, r.start, p.today, p.bucket));
        const starts = grams[0].map(x => x.start);
        const g = (i: number, mi: number) => grams[mi][i].value;
        const avgG = MACROS.map(m => avg(days.map(m.pick)));
        const split = (vals: (number | null)[]) => vals.every(v => v != null) ? vals.map(v => fmt(v!)).join(" · ") : "–";
        return {
            loading: false, error: r.error, bucket: p.bucket,
            empty: days.length ? null : emptyFood,
            starts,
            // Stacked in grams, the unit of the headline; the point's readout adds the energy.
            points: toPoints(starts, Object.fromEntries(MACROS.map((m, mi) => [m.key, grams[mi].map(x => x.value)]))),
            series: MACROS.map(m => ({ key: m.key, label: m.label, kind: "bars" as const, color: m.color, stack: "g" })),
            fromZero: true,
            summary: { label: "Average P · F · C", value: split(avgG), unit: "g" },
            pointHeadline: i => {
                const vals = MACROS.map((_, mi) => g(i, mi));
                const kcal = vals.every(v => v != null) ? vals.reduce<number>((s, v, mi) => s + v! * MACROS[mi].kcal, 0) : null;
                return { value: split(vals), unit: kcal != null ? `g · ${fmt(kcal)} kcal` : "g" };
            },
            legend: MACROS.map(m => ({ label: m.label, color: m.color, kind: "bar" as const, note: `${m.kcal} kcal per gram.` })),
            facts: days.length ? MACROS.map((m, mi) => {
                const kcal = avgG.reduce<number>((s, v, i) => s + (v ?? 0) * MACROS[i].kcal, 0);
                return { label: `${m.label} share`, value: kcal ? `${fmt(((avgG[mi] ?? 0) * m.kcal / kcal) * 100)} %` : "–" };
            }) : [],
            rows: [...days].reverse().map(d => ({ key: d.date, label: dayLabel(d.date), value: `${fmt(d.totals.proteinG)} · ${fmt(d.totals.fatG)} · ${fmt(d.totals.carbsG)} g`, sub: `${fmt(d.totals.kcal)} kcal` })),
        };
    }, [r, p.bucket, p.today]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

/** Expenditure lives in weeks: the API gives up to 104 of them. */
function weeksFor(p: Period) {
    const from = p.from ?? shiftDate(p.today, -7 * 104);
    return Math.min(104, Math.max(1, Math.ceil((toMs(p.today) - toMs(from)) / (7 * 86_400_000)) + 1));
}

export function ExpenditureMetric({ def, balance = false }: { def: MetricDef; balance?: boolean }) {
    const p = usePeriod(def);
    const hide = usePreferences().preferences.privacy.hideSensitiveNumbers;
    const weeks = weeksFor(p);
    const { data, loading, error } = useLoad(`expenditure:${p.today}:${weeks}`, () => getExpenditure(p.today, weeks));

    const model = useMemo((): MetricModel => {
        if (data === undefined) return { ...loadingModel(p.bucket), loading, error };
        if (data === null) return { ...loadingModel(p.bucket), loading: false, error, empty: "The expenditure estimate is turned off in Settings." };
        const from = p.from ?? data.weeks.find(w => w.expenditureKcal != null || (!balance && w.importedKcal != null))?.weekStart ?? p.today;
        const rows = data.weeks.filter(w => w.weekStart >= shiftDate(from, -6));
        const pick = balance
            ? (w: typeof rows[number]) => (w.intakeKcal != null && w.expenditureKcal != null && w.completeDays > 0 ? w.intakeKcal - w.expenditureKcal : null)
            : (w: typeof rows[number]) => w.expenditureKcal;
        const b = bucketize(rows, w => w.weekStart, pick, from, p.today, p.bucket);
        const vals = present(rows.map(pick));
        // MacroFactor's own estimate, for the weeks it was imported (#127).
        const mf = balance ? [] : bucketize(rows, w => w.weekStart, w => w.importedKcal ?? null, from, p.today, p.bucket);
        const hasImported = mf.some(x => x.value != null);
        const f = (v: number) => (hide ? HIDDEN : balance ? `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v))}` : fmt(v));
        const unit = hide ? undefined : "kcal";
        const first = vals[0], last = vals[vals.length - 1];
        return {
            loading: false, error, bucket: p.bucket, hideValues: hide,
            empty: vals.length || hasImported ? null : balance ? "Log a full week of food to see how intake compares with expenditure." : "Log food and weigh in for a week to get an estimate.",
            starts: b.map(x => x.start),
            points: toPoints(b.map(x => x.start), { v: b.map(x => x.value), ...(hasImported ? { mf: mf.map(x => x.value) } : {}) }),
            series: balance
                ? [{ key: "v", label: "Energy balance", kind: "bars", color: "var(--chart-2)", negativeColor: "var(--chart-1)" }]
                : [{ key: "v", label: "Expenditure", kind: "line", color: "var(--chart-1)", area: true }, ...(hasImported ? [{ key: "mf", label: "MacroFactor", kind: "line" as const, color: "var(--chart-2)" }] : [])],
            summary: balance
                ? { label: "Average per day", value: avg(vals) == null ? "–" : f(avg(vals)!), unit, diff: { label: "Now", value: hide ? HIDDEN : last == null ? "–" : `${f(last)} kcal`, tone: "neutral" } }
                : { label: "Current estimate", value: f(data.kcal), unit, diff: first != null && last != null && vals.length > 1 ? { label: "Difference", value: hide ? HIDDEN : `${signed(last - first, 0)} kcal`, tone: "neutral" } : null },
            pointHeadline: i => ({ value: b[i].value == null ? "–" : f(b[i].value!), unit,
                diff: hasImported && mf[i].value != null ? { label: "MacroFactor", value: `${f(mf[i].value!)}${unit ? ` ${unit}` : ""}`, tone: "neutral" as const } : null }),
            legend: balance
                ? [
                    { label: "Surplus", color: "var(--chart-2)", kind: "bar", note: "Ate more than you burned, per day on average." },
                    { label: "Deficit", color: "var(--chart-1)", kind: "bar", note: "Burned more than you ate." },
                ]
                : [
                    { label: "Expenditure", color: "var(--chart-1)", kind: "line", note: data.quality === "Imported" ? "Starting from your MacroFactor estimate." : "Estimated from what you ate and how your weight trend moved." },
                    ...(hasImported ? [{ label: "MacroFactor", color: "var(--chart-2)", kind: "line" as const, note: "Its own estimate, for the weeks you imported." }] : []),
                ],
            facts: balance
                ? [{ label: "Weeks in surplus", value: `${vals.filter(v => v > 0).length} of ${vals.length}` }, { label: "Weeks in deficit", value: `${vals.filter(v => v < 0).length} of ${vals.length}` }]
                : [{ label: "Confidence", value: data.quality === "Imported" ? "From MacroFactor" : data.quality }, { label: "Formula start", value: hide ? HIDDEN : `${fmt(data.formulaKcal)} kcal` }],
            rows: [...rows].reverse().filter(w => pick(w) != null).map(w => ({
                key: w.weekStart, label: bucketLabel(w.weekStart, "Week"), value: `${f(pick(w)!)}${unit ? ` ${unit}` : ""}`,
                sub: balance ? `${w.completeDays} complete ${w.completeDays === 1 ? "day" : "days"}` : w.intakeKcal != null && !hide ? `Ate ${fmt(w.intakeKcal)} kcal a day` : undefined,
            })),
        };
    }, [data, loading, error, p.bucket, p.from, p.today, hide, balance]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function EnergyBalanceMetric({ def }: { def: MetricDef }) {
    return <ExpenditureMetric def={def} balance />;
}
