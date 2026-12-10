import type { ReactNode } from "react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import MetricCard from "../dashboard/components/MetricCard.tsx";
import Sparkline from "../../components/viz/Sparkline.tsx";
import MiniBars from "../../components/viz/MiniBars.tsx";
import DivergingBars from "../../components/viz/DivergingBars.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import { lastDays, summarizeWeight } from "../dashboard/useDashboardData.ts";
import { effortValue } from "../activity/bestEfforts.ts";
import { METRICS, SECTIONS, metricPath, type MetricDef } from "./metrics.ts";
import { useOverview, type Overview } from "./useOverview.ts";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tiles.css";
import "../../components/viz/viz.css";
import "./insights.css";

interface Tile { period: string; chart: ReactNode; value?: ReactNode; unit?: string; empty?: string; title?: string; to?: string }

const one = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const mean = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}`;

/** What each metric's tile shows: a mini chart of its recent past and one number. Undefined while it loads. */
function tileFor(m: MetricDef, o: Overview, hide: boolean): Tile | undefined {
    const today = localToday();
    const week = lastDays(7, today);
    const food = o.food?.filter(d => d.entries > 0) ?? [];
    const target = o.food?.[o.food.length - 1]?.targets ?? null;
    const healthDay = <T,>(rows: T[] | undefined, date: (r: T) => string, v: (r: T) => number | null) =>
        week.map(d => { const r = rows?.find(x => date(x) === d); return r ? v(r) : null; });
    const weight = o.body ? summarizeWeight(o.body, today) : undefined;
    switch (m.key) {
        case "lifts": {
            const top = o.lifts?.lifts.find(l => l.exerciseId === o.lifts?.selected);
            if (!o.lifts) return undefined;
            return top
                ? { title: top.name, period: "Est. 1RM, 6 months", to: metricPath("lifts", top.exerciseId), chart: <Sparkline values={top.spark} color="var(--chart-1)" />, value: one(top.currentE1rmKg, 1), unit: "kg" }
                : { period: "Last 6 months", chart: null, empty: "Log a weighted lift" };
        }
        case "workouts":
            return o.weeks && { period: "Last 8 weeks", chart: <MiniBars values={o.weeks.points.map(p => p.workouts)} target={o.weeks.weeklyGoal || null} lastIsToday color="var(--chart-1)" />,
                value: o.weeks.points.at(-1)?.workouts ?? 0, unit: "this week" };
        case "volume": {
            if (!o.weeks) return undefined;
            const kg = o.weeks.points.at(-1)?.volumeKg ?? 0;
            return { period: "Last 8 weeks", chart: <MiniBars values={o.weeks.points.map(p => p.volumeKg)} lastIsToday color="var(--chart-1)" />,
                value: kg >= 10_000 ? one(kg / 1000, 1) : one(kg), unit: kg >= 10_000 ? "t this week" : "kg this week" };
        }
        case "muscles": {
            if (!o.muscles) return undefined;
            const top = o.muscles.muscles[0];
            return top?.sets
                ? { period: "Sets a week, 4 weeks", chart: <MiniBars values={o.muscles.muscles.slice(0, 6).map(x => x.setsPerWeek)} color="var(--chart-1)" />, value: top.muscle, unit: `${one(top.setsPerWeek, 1)}/wk` }
                : { period: "Last 4 weeks", chart: null, empty: "No sets yet" };
        }
        case "effort": {
            if (!o.weeks) return undefined;
            const rir = o.weeks.points.map(p => p.avgRir ?? null);
            const last = rir.filter((v): v is number => v != null).at(-1);
            return { period: "Avg RIR, 8 weeks", chart: <MiniBars values={rir} lastIsToday color="var(--chart-1)" />, value: last == null ? undefined : one(last, 1), unit: "RIR",
                empty: last == null ? "Log RIR on your sets" : undefined };
        }
        case "load": {
            if (o.load === undefined) return undefined;
            const fitness = (o.load?.days ?? []).map(d => d.fitness).filter((v): v is number => v != null);
            return fitness.length ? { period: "Fitness, 8 weeks", chart: <Sparkline values={fitness} color="var(--chart-1)" />, value: one(fitness.at(-1)!), unit: "a day" }
                : { period: "Last 8 weeks", chart: null, empty: "Rate a session's effort" };
        }
        case "records":
            return o.months && { period: "Last 6 months", chart: <MiniBars values={o.months.points.map(p => p.records)} lastIsToday color="var(--chart-2)" />,
                value: o.months.points.at(-1)?.records ?? 0, unit: "this month" };
        case "weight":
            if (o.body === undefined) return undefined;
            return weight ? { period: "Last 30 days", chart: <Sparkline values={weight.line} dots={weight.dots} color="var(--chart-1)" />, value: hide ? "Hidden" : one(weight.trendKg, 1), unit: hide ? undefined : "kg" }
                : { period: "Last 30 days", chart: null, empty: "No weigh-ins yet" };
        case "body-fat": {
            if (o.body === undefined) return undefined;
            const bf = o.body.filter(e => e.bodyFatPct != null);
            return bf.length ? { period: "Last readings", chart: <Sparkline values={bf.slice(-12).map(e => e.bodyFatPct!)} color="var(--chart-1)" />, value: one(bf.at(-1)!.bodyFatPct!, 1), unit: "%" }
                : { period: "Your readings", chart: null, empty: "No body fat readings" };
        }
        case "calories": case "protein": {
            if (!o.food) return undefined;
            const key = m.key === "calories" ? "kcal" : "proteinG";
            const avg = mean(food.map(d => d.totals[key]));
            return { period: "Last 7 days", chart: <MiniBars values={o.food.map(d => (d.entries ? d.totals[key] : null))} target={target?.[key] ?? null} lastIsToday color={m.key === "calories" ? "var(--chart-1)" : "var(--macro-protein)"} />,
                value: avg == null ? undefined : hide && key === "kcal" ? "Hidden" : one(avg), unit: key === "kcal" ? (hide ? undefined : "kcal avg") : "g avg", empty: avg == null ? "No food logged" : undefined };
        }
        case "macros": {
            if (!o.food) return undefined;
            const p = mean(food.map(d => d.totals.proteinG)), f = mean(food.map(d => d.totals.fatG)), c = mean(food.map(d => d.totals.carbsG));
            return { period: "Avg, last 7 days", chart: <MiniBars values={[p, f, c]} color="var(--macro-carbs)" />, value: p == null ? undefined : `${one(p)} · ${one(f!)} · ${one(c!)}`, unit: "g",
                empty: p == null ? "No food logged" : undefined };
        }
        case "protein-per-kg": {
            if (!o.food || o.body === undefined) return undefined;
            const kg = weight?.trendKg;
            const vals = o.food.map(d => (kg && d.entries ? d.totals.proteinG / kg : null));
            const avg = mean(vals.filter((v): v is number => v != null));
            return { period: "Last 7 days", chart: <MiniBars values={vals} target={kg && target ? target.proteinG / kg : null} lastIsToday color="var(--macro-protein)" />,
                value: avg == null ? undefined : one(avg, 1), unit: "g/kg", empty: !kg ? "Log a weigh-in" : avg == null ? "No food logged" : undefined };
        }
        case "expenditure": {
            if (o.expenditure === undefined) return undefined;
            const e = o.expenditure;
            return { period: "Last 8 weeks", chart: <Sparkline values={(e?.weeks ?? []).map(w => w.expenditureKcal).filter((v): v is number => v != null)} color="var(--chart-1)" />,
                value: !e ? undefined : hide ? "Hidden" : one(e.kcal), unit: e && !hide ? "kcal" : undefined, empty: !e ? "Turned off" : undefined };
        }
        case "energy-balance": {
            if (o.expenditure === undefined) return undefined;
            const bal = (o.expenditure?.weeks ?? []).map(w => (w.intakeKcal != null && w.expenditureKcal != null && w.completeDays > 0 ? w.intakeKcal - w.expenditureKcal : null));
            const last = bal.filter((v): v is number => v != null).at(-1);
            return { period: "Per day, 8 weeks", chart: <DivergingBars values={bal} up="var(--chart-2)" down="var(--chart-1)" />,
                value: last == null ? undefined : `${last >= 0 ? "+" : "−"}${one(Math.abs(last))}`, unit: "kcal", empty: last == null ? "Log a full week" : undefined };
        }
        case "sleep": {
            if (!o.health) return undefined;
            const byDay = new Map<string, number>();
            o.health.sleep.forEach(s => byDay.set(s.date, (byDay.get(s.date) ?? 0) + s.asleepMin));
            const vals = week.map(d => byDay.get(d) ?? null);
            const last = vals.filter((v): v is number => v != null).at(-1);
            return { period: "Last 7 nights", chart: <MiniBars values={vals} target={480} color="var(--chart-1)" />, value: last == null ? undefined : hm(last), unit: "last night", empty: last == null ? "No sleep data" : undefined };
        }
        case "hrv": case "resting-hr": {
            if (!o.health) return undefined;
            const vals = healthDay(o.health.heart, h => h.date, h => (m.key === "hrv" ? h.hrvRmssdMs : h.restingHr)).filter((v): v is number => v != null);
            return vals.length ? { period: "Last 7 days", chart: <Sparkline values={vals} color="var(--chart-1)" />, value: one(vals.at(-1)!), unit: m.key === "hrv" ? "ms" : "bpm" }
                : { period: "Last 7 days", chart: null, empty: "No data from a health source" };
        }
        case "steps": {
            if (!o.health) return undefined;
            const vals = healthDay(o.health.activity, a => a.date, a => a.steps);
            return { period: "Last 7 days", chart: <MiniBars values={vals} target={10_000} lastIsToday color="var(--chart-1)" />, value: one(vals.at(-1) ?? 0), unit: "today" };
        }
        case "cardio": {
            if (!o.cardio) return undefined;
            const km = o.cardio.points.at(-1)?.distanceKm ?? 0;
            return { period: "Distance, 8 weeks", chart: <MiniBars values={o.cardio.points.map(p => p.distanceKm)} lastIsToday color="var(--chart-1)" />, value: one(km, 1), unit: "km this week" };
        }
        case "routes":
            return { period: "Every GPS track", chart: null, empty: "Open the map" };
        case "gear":
            return { period: "Shoes, bike, belt", chart: null, empty: "See what each item did" };
        case "best-efforts": {
            if (!o.efforts) return undefined;
            const five = o.efforts.find(r => r.key === "5k") ?? o.efforts[0];
            return five ? { period: `${five.label}, ${five.sport.toLowerCase()}`, chart: <Sparkline values={five.progression.map(p => -p.effort.durationS)} color="var(--chart-2)" />, value: effortValue(five.best.effort), unit: "best" }
                : { period: "From your GPS activities", chart: null, empty: "No GPS activities yet" };
        }
    }
}

/** Insights: every metric as a tile, grouped. Each opens its own graph. */
function InsightsIndexPage() {
    const o = useOverview();
    const { preferences } = usePreferences();
    const hide = preferences.privacy.hideSensitiveNumbers;
    const sections = SECTIONS.filter(s => !s.module || preferences.modules[s.module]);

    return (
        <div className="insights-index">
            <HeaderComponent title="Insights" />
            <div className="insights-index-body">
                {sections.map(s => (
                    <section key={s.key} className="dash-section" aria-labelledby={`ins-${s.key}`}>
                        <header className="dash-section-head"><h2 id={`ins-${s.key}`} className="dash-section-title">{s.title}</h2></header>
                        <div className="dash-grid">
                            {METRICS.filter(m => m.section === s.key && (!m.module || preferences.modules[m.module])).map(m => {
                                const t = tileFor(m, o, hide);
                                return (
                                    <div key={m.key} className="dash-cell dash-cell-metric">
                                        {t ? <MetricCard title={t.title ?? m.title} period={t.period} chart={t.chart} value={t.value} unit={t.unit} empty={t.empty} to={t.to ?? metricPath(m.key)} />
                                            : <div className="dash-card metric-card insights-tile-loading skeleton" aria-label={`${m.title}, loading`} />}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}

export default InsightsIndexPage;
