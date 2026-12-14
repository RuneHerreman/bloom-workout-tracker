import type { ReactNode } from "react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import MetricTile, { SkeletonTile } from "../../components/ui/MetricTile.tsx";
import TileGrid from "../../components/ui/TileGrid.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import GoalsSection from "../goals/GoalsSection.tsx";
import Sparkline from "../../components/viz/Sparkline.tsx";
import MiniBars from "../../components/viz/MiniBars.tsx";
import DivergingBars from "../../components/viz/DivergingBars.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { effortValue } from "../activity/bestEfforts.ts";
import { METRICS, SECTIONS, metricPath, type MetricDef } from "./metrics.ts";
import { useOverview, type Overview } from "./useOverview.ts";
import type { OverviewFoodDay } from "./api.ts";
import { sleepParts } from "./sleepStats.ts";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tiles.css";
import "../../components/viz/viz.css";
import "./insights.css";

interface Tile { period: string; chart: ReactNode; value?: ReactNode; unit?: string; empty?: string; title?: string; to?: string }

const one = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const mean = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}`;

/** The period each tile shows while it loads: the one it has when there is data, so only the chart and number arrive. */
const LOADING_PERIOD: Record<string, string> = {
    lifts: "Est. 1RM, 6 months", workouts: "Last 8 weeks", volume: "Last 8 weeks", muscles: "Sets a week, 4 weeks", effort: "Avg RIR, 8 weeks",
    load: "Fitness, 8 weeks", records: "Last 6 months", weight: "Last 30 days", "body-fat": "Last readings", calories: "Last 7 days", protein: "Last 7 days",
    macros: "Avg, last 7 days", "protein-per-kg": "Last 7 days", expenditure: "Last 8 weeks", "energy-balance": "Per day, 8 weeks", sleep: "Last 7 nights",
    hrv: "Last 7 days", "resting-hr": "Last 7 days", "heart-rate": "Last 7 days", "vo2-max": "Last 90 days", spo2: "Last 7 days", "respiratory-rate": "Last 7 days", steps: "Last 7 days", cardio: "Distance, 8 weeks", routes: "Every GPS track", gear: "Shoes, bike, belt",
    "best-efforts": "From your GPS activities",
};

/** What each metric's tile shows: a mini chart of its recent past and one number. Undefined while it loads. */
function tileFor(m: MetricDef, o: Overview | undefined, hide: boolean): Tile | undefined {
    if (!o) return undefined;
    const { training, body, food, health, cardio, expenditure } = o;
    const logged = food?.days.filter(d => d.logged) ?? [];
    const trendKg = body.trendKg;
    const last = (vs: (number | null)[]) => vs.filter((v): v is number => v != null).at(-1);
    switch (m.key) {
        case "lifts": {
            const top = training.lift;
            return top
                ? { title: top.name, period: "Est. 1RM, 6 months", to: metricPath("lifts", top.exerciseId), chart: <Sparkline values={top.spark} color="var(--chart-1)" />, value: one(top.currentE1rmKg, 1), unit: "kg" }
                : { period: "Last 6 months", chart: null, empty: "Log a weighted lift" };
        }
        case "workouts":
            return { period: "Last 8 weeks", chart: <MiniBars values={training.weeks.map(w => w.workouts)} target={training.weeklyGoal || null} lastIsToday color="var(--chart-1)" />,
                value: training.weeks.at(-1)?.workouts ?? 0, unit: "this week" };
        case "volume": {
            const kg = training.weeks.at(-1)?.volumeKg ?? 0;
            return { period: "Last 8 weeks", chart: <MiniBars values={training.weeks.map(w => w.volumeKg)} lastIsToday color="var(--chart-1)" />,
                value: kg >= 10_000 ? one(kg / 1000, 1) : one(kg), unit: kg >= 10_000 ? "t this week" : "kg this week" };
        }
        case "muscles": {
            const top = training.muscles[0];
            return top?.sets
                ? { period: "Sets a week, 4 weeks", chart: <MiniBars values={training.muscles.map(x => x.setsPerWeek)} color="var(--chart-1)" />, value: top.muscle, unit: `${one(top.setsPerWeek, 1)}/wk` }
                : { period: "Last 4 weeks", chart: null, empty: "No sets yet" };
        }
        case "effort": {
            const rir = training.weeks.map(w => w.avgRir);
            const latest = last(rir);
            return { period: "Avg RIR, 8 weeks", chart: <MiniBars values={rir} lastIsToday color="var(--chart-1)" />, value: latest == null ? undefined : one(latest, 1), unit: "RIR",
                empty: latest == null ? "Log RIR on your sets" : undefined };
        }
        case "load": {
            const fitness = o.loadFitness ?? [];
            return fitness.length ? { period: "Fitness, 8 weeks", chart: <Sparkline values={fitness} color="var(--chart-1)" />, value: one(fitness.at(-1)!), unit: "a day" }
                : { period: "Last 8 weeks", chart: null, empty: "Rate a session's effort" };
        }
        case "records":
            return { period: "Last 6 months", chart: <MiniBars values={training.monthlyRecords} lastIsToday color="var(--chart-2)" />,
                value: training.monthlyRecords.at(-1) ?? 0, unit: "this month" };
        case "weight":
            return trendKg != null ? { period: "Last 30 days", chart: <Sparkline values={body.weightLine} dots={body.weightDots} color="var(--chart-1)" />, value: hide ? "Hidden" : one(trendKg, 1), unit: hide ? undefined : "kg" }
                : { period: "Last 30 days", chart: null, empty: "No weigh-ins yet" };
        case "body-fat":
            return body.bodyFat.length ? { period: "Last readings", chart: <Sparkline values={body.bodyFat} color="var(--chart-1)" />, value: one(body.bodyFat.at(-1)!, 1), unit: "%" }
                : { period: "Your readings", chart: null, empty: "No body fat readings" };
        case "calories": case "protein": {
            if (!food) return undefined;
            const kcal = m.key === "calories";
            const pick = (d: (typeof food.days)[number]) => (kcal ? d.kcal : d.proteinG);
            const avg = mean(logged.map(pick));
            return { period: "Last 7 days", chart: <MiniBars values={food.days.map(d => (d.logged ? pick(d) : null))} target={(kcal ? food.targetKcal : food.targetProteinG) ?? null} lastIsToday color={kcal ? "var(--chart-1)" : "var(--macro-protein)"} />,
                value: avg == null ? undefined : hide && kcal ? "Hidden" : one(avg), unit: kcal ? (hide ? undefined : "kcal avg") : "g avg", empty: avg == null ? "No food logged" : undefined };
        }
        case "macros": {
            if (!food) return undefined;
            const p = mean(logged.map(d => d.proteinG)), f = mean(logged.map(d => d.fatG)), c = mean(logged.map(d => d.carbsG));
            // One stacked bar a day (protein at the bottom), like the sleep tile; the number is the week's average.
            const day = (pick: (d: OverviewFoodDay) => number) => food.days.map(d => (d.logged ? pick(d) : null));
            const parts = [
                { color: "var(--macro-protein)", values: day(d => d.proteinG) },
                { color: "var(--macro-fat)", values: day(d => d.fatG) },
                { color: "var(--macro-carbs)", values: day(d => d.carbsG) },
            ];
            const totals = food.days.map(d => (d.logged ? d.proteinG + d.fatG + d.carbsG : null));
            return { period: "Avg, last 7 days", chart: <MiniBars values={totals} parts={parts} lastIsToday color="var(--macro-carbs)" />, value: p == null ? undefined : `${one(p)} · ${one(f!)} · ${one(c!)}`, unit: "g",
                empty: p == null ? "No food logged" : undefined };
        }
        case "protein-per-kg": {
            if (!food) return undefined;
            const vals = food.days.map(d => (trendKg && d.logged ? d.proteinG / trendKg : null));
            const avg = mean(vals.filter((v): v is number => v != null));
            return { period: "Last 7 days", chart: <MiniBars values={vals} target={trendKg && food.targetProteinG ? food.targetProteinG / trendKg : null} lastIsToday color="var(--macro-protein)" />,
                value: avg == null ? undefined : one(avg, 1), unit: "g/kg", empty: !trendKg ? "Log a weigh-in" : avg == null ? "No food logged" : undefined };
        }
        case "expenditure": {
            const e = expenditure;
            return { period: "Last 8 weeks", chart: <Sparkline values={(e?.weekly ?? []).filter((v): v is number => v != null)} color="var(--chart-1)" />,
                value: !e ? undefined : hide ? "Hidden" : one(e.kcal), unit: e && !hide ? "kcal" : undefined, empty: !e ? "Turned off" : undefined };
        }
        case "energy-balance": {
            const bal = expenditure?.balance ?? [];
            const latest = last(bal);
            return { period: "Per day, 8 weeks", chart: <DivergingBars values={bal} up="var(--chart-2)" down="var(--chart-1)" />,
                value: latest == null ? undefined : `${latest >= 0 ? "+" : "−"}${one(Math.abs(latest))}`, unit: "kcal", empty: latest == null ? "Log a full week" : undefined };
        }
        case "sleep": {
            if (!health) return undefined;
            const latest = last(health.sleepMin.slice(-2));
            return { period: "Last 7 nights", chart: <MiniBars values={health.sleepMin} parts={sleepParts(health.sleepStages ?? [])} target={480} color="var(--chart-1)" />, value: latest == null ? "–" : hm(latest), unit: "last night", empty: latest == null && last(health.sleepMin) == null ? "No sleep data" : undefined };
        }
        case "hrv": case "resting-hr": {
            if (!health) return undefined;
            const vals = (m.key === "hrv" ? health.hrv : health.restingHr).filter((v): v is number => v != null);
            return vals.length ? { period: "Last 7 days", chart: <Sparkline values={vals} color="var(--chart-1)" />, value: one(vals.at(-1)!), unit: m.key === "hrv" ? "ms" : "bpm" }
                : { period: "Last 7 days", chart: null, empty: "No data from a health source" };
        }
        case "steps": {
            if (!health) return undefined;
            return { period: "Last 7 days", chart: <MiniBars values={health.steps} target={10_000} lastIsToday color="var(--chart-1)" />, value: health.steps.at(-1) == null ? undefined : one(health.steps.at(-1)!), unit: "today" };
        }
        case "cardio": {
            if (!cardio) return undefined;
            return { period: "Distance, 8 weeks", chart: <MiniBars values={cardio.weeklyKm} lastIsToday color="var(--chart-1)" />, value: one(cardio.weeklyKm.at(-1) ?? 0, 1), unit: "km this week" };
        }
        case "heart-rate": case "vo2-max": case "spo2": case "respiratory-rate": {
            if (!health) return undefined;
            const [series, unit, decimals] = m.key === "heart-rate" ? [health.heartRate, "bpm avg", 0] as const
                : m.key === "vo2-max" ? [health.vo2Max, "ml/kg/min", 1] as const
                : m.key === "spo2" ? [health.spO2, "%", 1] as const
                : [health.respiratory, "breaths/min", 1] as const;
            const vals = series.filter((v): v is number => v != null);
            const period = m.key === "vo2-max" ? "Last 90 days" : "Last 7 days";
            // Only without a watch value: the two are never mixed.
            const estimate = m.key === "vo2-max" && !vals.length ? health.vo2MaxEstimate : null;
            if (estimate) return { period: "Estimate from a run", chart: null, value: one(estimate.value, 1), unit };
            return vals.length ? { period, chart: <Sparkline values={vals} color="var(--chart-1)" />, value: one(vals.at(-1)!, decimals), unit }
                : { period, chart: null, empty: "No data from a health source" };
        }
        case "routes":
            return { period: "Every GPS track", chart: null, empty: "Open the map" };
        case "gear":
            return { period: "Shoes, bike, belt", chart: null, empty: "See what each item did" };
        case "best-efforts": {
            if (!cardio) return undefined;
            const best = cardio.best;
            return best ? { period: `${best.label}, ${(cardio.bestSport ?? "").toLowerCase()}`, chart: <Sparkline values={cardio.bestProgression.map(s => -s)} color="var(--chart-2)" />, value: effortValue(best), unit: "best" }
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
                {preferences.modules.goals && <GoalsSection />}
                {sections.map(s => (
                    <section key={s.key} className="dash-section" aria-labelledby={`ins-${s.key}`}>
                        <SectionHeader id={`ins-${s.key}`} title={s.title} />
                        <TileGrid>
                            {METRICS.filter(m => m.section === s.key && (!m.module || preferences.modules[m.module])).map(m => {
                                const t = tileFor(m, o, hide);
                                return (
                                    <div key={m.key} className="ui-tile-cell ui-tile-cell-metric">
                                        {t ? <MetricTile title={t.title ?? m.title} period={t.period} chart={t.chart} value={t.value} unit={t.unit} empty={t.empty} to={t.to ?? metricPath(m.key)} />
                                            : <SkeletonTile title={m.title} period={LOADING_PERIOD[m.key]} />}
                                    </div>
                                );
                            })}
                        </TileGrid>
                    </section>
                ))}
            </div>
        </div>
    );
}

export default InsightsIndexPage;
