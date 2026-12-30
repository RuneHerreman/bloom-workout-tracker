import LoadFailed from "../../components/ui/LoadFailed.tsx";
import type { ReactNode } from "react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import MetricTile, { SkeletonTile } from "../../components/ui/MetricTile.tsx";
import TileGrid from "../../components/ui/TileGrid.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import GoalsSection from "../goals/GoalsSection.tsx";
import HowYouCompare from "./components/HowYouCompare.tsx";
import Sparkline from "../../components/viz/Sparkline.tsx";
import MiniBars from "../../components/viz/MiniBars.tsx";
import DivergingBars from "../../components/viz/DivergingBars.tsx";
import DayLine from "../../components/viz/DayLine.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { effortValue } from "../activity/bestEfforts.ts";
import { useLoad } from "./metric/useLoad.ts";
import { getEnergyBalance } from "../food/api.ts";
import type { EnergyBalanceData } from "../food/types.ts";
import { localToday } from "../body/api.ts";
import { shiftDate } from "../food/timeline.ts";
import { getHeartRateDay, type GetHeartRateDayOutput } from "../health/api.ts";
import { getZones } from "../zones/api.ts";
import { zoneColourVar, ZONE_NAMES } from "../zones/zones.ts";
import { dayLabel } from "./pages/shared.ts";
import { METRICS, SECTIONS, metricPath, strengthPath, type MetricDef } from "./metrics.ts";
import { useOverview, type Overview } from "./useOverview.ts";
import type { OverviewFoodDay } from "./api.ts";
import { sleepParts } from "./sleepStats.ts";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tiles.css";
import "../../components/viz/viz.css";
import "./insights.css";
import {t} from "../../i18n/index.ts";

interface Tile { period: string; chart: ReactNode; value?: ReactNode; unit?: string; empty?: string; title?: string; to?: string }

const one = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const mean = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}`;

/** The period each tile shows while it loads: the one it has when there is data, so only the chart and number arrive. */
const LOADING_PERIOD: Record<string, string> = {
    exercises: t("Est. 1RM, 6 months"), workouts: t("Last 8 weeks"), volume: t("Last 8 weeks"), muscles: t("Sets a week, 4 weeks"), effort: t("Avg RIR, 8 weeks"),
    load: t("Fitness, 8 weeks"), weight: t("Last 30 days"), "body-fat": t("Last readings"), calories: t("Last 7 days"), protein: t("Last 7 days"),
    macros: t("Avg, last 7 days"), "protein-per-kg": t("Last 7 days"), expenditure: t("Last 8 weeks"), "energy-balance": t("Per day, 8 weeks"), sleep: t("Last 7 nights"),
    hrv: t("Last 7 days"), "resting-hr": t("Last 7 days"), "heart-rate": t("Today"), "vo2-max": t("Last 90 days"), spo2: t("Last 7 days"), "respiratory-rate": t("Last 7 days"), steps: t("Last 7 days"), "active-minutes": t("Last 7 days"), cardio: t("Distance, 8 weeks"), routes: t("Every GPS track"), gear: t("Shoes, bike, belt"),
    "best-efforts": t("From your GPS activities"),
};

/** The heart-rate day the tile draws, and the zone bounds that colour it. */
interface HeartDay { day: string; readings: GetHeartRateDayOutput; bounds: number[] | null }

const SLOT_MIN = 5;

/** The latest day with readings, midnight to midnight, like the day view it opens. */
function heartTile({ day, readings, bounds }: HeartDay): Tile {
    const bySlot = new Map(readings.slots.map(s => [s.minute / SLOT_MIN, s.bpm]));
    return {
        period: day === localToday() ? t("Today") : dayLabel(day), to: `${metricPath("heart-rate")}?range=1D&day=${day}`,
        chart: <DayLine values={Array.from({ length: Math.round(readings.minutes / SLOT_MIN) }, (_, i) => bySlot.get(i) ?? null)}
            zones={bounds ? { bounds, colors: ZONE_NAMES.map((_, i) => zoneColourVar(i)) } : undefined} />,
        value: readings.avgBpm == null ? undefined : one(readings.avgBpm), unit: t("bpm avg"),
    };
}

/** What each metric's tile shows: a mini chart of its recent past and one number. Undefined while it loads. */
function tileFor(m: MetricDef, o: Overview | undefined, hide: boolean, energy: EnergyBalanceData | null | undefined, heart: HeartDay | null | undefined): Tile | undefined {
    // Doors to a page of their own: nothing to wait for.
    if (m.key === "routes") return { period: t("Every GPS track"), chart: null, empty: t("Open the map") };
    if (m.key === "gear") return { period: t("Shoes, bike, belt"), chart: null, empty: t("See what each item did") };
    if (!o) return undefined;
    const { training, body, food, health, cardio, expenditure } = o;
    const logged = food?.days.filter(d => d.logged) ?? [];
    const trendKg = body.trendKg;
    const last = (vs: (number | null)[]) => vs.filter((v): v is number => v != null).at(-1);
    switch (m.key) {
        case "exercises": {
            const top = training.lift;
            return top
                ? { title: top.name, period: t("Est. 1RM, 6 months"), to: strengthPath(top.exerciseId, "e1rm"), chart: <Sparkline values={top.spark} color="var(--chart-1)" />, value: one(top.currentE1rmKg, 1), unit: "kg" }
                : { period: t("Last 6 months"), chart: null, empty: t("Log a weighted lift") };
        }
        case "workouts":
            return { period: t("Last 8 weeks"), chart: <MiniBars values={training.weeks.map(w => w.workouts)} target={training.weeklyGoal || null} lastIsToday color="var(--chart-1)" />,
                value: training.weeks.at(-1)?.workouts ?? 0, unit: t("this week") };
        case "volume": {
            const kg = training.weeks.at(-1)?.volumeKg ?? 0;
            return { period: t("Last 8 weeks"), chart: <MiniBars values={training.weeks.map(w => w.volumeKg)} lastIsToday color="var(--chart-1)" />,
                value: kg >= 10_000 ? one(kg / 1000, 1) : one(kg), unit: kg >= 10_000 ? t("t this week") : t("kg this week") };
        }
        case "muscles": {
            const top = training.muscles[0];
            return top?.sets
                ? { period: t("Sets a week, 4 weeks"), chart: <MiniBars values={training.muscles.map(x => x.setsPerWeek)} color="var(--chart-1)" />, value: top.muscle, unit: `${one(top.setsPerWeek, 1)}/wk` }
                : { period: t("Last 4 weeks"), chart: null, empty: t("No sets yet") };
        }
        case "effort": {
            const rir = training.weeks.map(w => w.avgRir);
            const latest = last(rir);
            return { period: t("Avg RIR, 8 weeks"), chart: <MiniBars values={rir} lastIsToday color="var(--chart-1)" />, value: latest == null ? undefined : one(latest, 1), unit: "RIR",
                empty: latest == null ? t("Log RIR on your sets") : undefined };
        }
        case "load": {
            const fitness = o.loadFitness ?? [];
            return fitness.length ? { period: t("Fitness, 8 weeks"), chart: <Sparkline values={fitness} color="var(--chart-1)" />, value: one(fitness.at(-1)!), unit: t("a day") }
                : { period: t("Last 8 weeks"), chart: null, empty: t("Rate a session's effort") };
        }
        case "weight":
            return trendKg != null ? { period: t("Last 30 days"), chart: <Sparkline values={body.weightLine} dots={body.weightDots} color="var(--chart-1)" />, value: hide ? "Hidden" : one(trendKg, 1), unit: hide ? undefined : "kg" }
                : { period: t("Last 30 days"), chart: null, empty: t("No weigh-ins yet") };
        case "body-fat":
            return body.bodyFat.length ? { period: t("Last readings"), chart: <Sparkline values={body.bodyFat} color="var(--chart-1)" />, value: one(body.bodyFat.at(-1)!, 1), unit: "%" }
                : { period: t("Your readings"), chart: null, empty: t("No body fat readings") };
        case "calories": case "protein": {
            if (!food) return undefined;
            const kcal = m.key === "calories";
            const pick = (d: (typeof food.days)[number]) => (kcal ? d.kcal : d.proteinG);
            const avg = mean(logged.map(pick));
            return { period: t("Last 7 days"), chart: <MiniBars values={food.days.map(d => (d.logged ? pick(d) : null))} target={(kcal ? food.targetKcal : food.targetProteinG) ?? null} lastIsToday color={kcal ? "var(--chart-1)" : "var(--macro-protein)"} />,
                value: avg == null ? undefined : hide && kcal ? "Hidden" : one(avg), unit: kcal ? (hide ? undefined : t("kcal avg")) : "g avg", empty: avg == null ? t("No food logged") : undefined };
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
            return { period: t("Avg, last 7 days"), chart: <MiniBars values={totals} parts={parts} lastIsToday color="var(--macro-carbs)" />, value: p == null ? undefined : `${one(p)} · ${one(f!)} · ${one(c!)}`, unit: "g",
                empty: p == null ? t("No food logged") : undefined };
        }
        case "protein-per-kg": {
            if (!food) return undefined;
            const vals = food.days.map(d => (trendKg && d.logged ? d.proteinG / trendKg : null));
            const avg = mean(vals.filter((v): v is number => v != null));
            return { period: t("Last 7 days"), chart: <MiniBars values={vals} target={trendKg && food.targetProteinG ? food.targetProteinG / trendKg : null} lastIsToday color="var(--macro-protein)" />,
                value: avg == null ? undefined : one(avg, 1), unit: "g/kg", empty: !trendKg ? t("Log a weigh-in") : avg == null ? t("No food logged") : undefined };
        }
        case "expenditure": {
            const e = expenditure;
            return { period: t("Last 8 weeks"), chart: <Sparkline values={(e?.weekly ?? []).filter((v): v is number => v != null)} color="var(--chart-1)" />,
                value: !e ? undefined : hide ? "Hidden" : one(e.kcal), unit: e && !hide ? "kcal" : undefined, empty: !e ? t("Turned off") : undefined };
        }
        case "energy-balance": {
            const bal = (energy?.weeks ?? []).map(w => w.balanceKcal);
            const latest = last(bal);
            return { period: t("Per day, 8 weeks"), chart: <DivergingBars values={bal} up="var(--chart-2)" down="var(--chart-1)" />,
                value: latest == null ? undefined : hide ? (latest >= 0 ? t("Surplus") : t("Deficit")) : `${latest >= 0 ? "+" : "−"}${one(Math.abs(latest))}`,
                unit: latest == null || hide ? undefined : "kcal", empty: latest == null ? t("Log a full week") : undefined };
        }
        case "sleep": {
            if (!health) return undefined;
            const latest = last(health.sleepMin.slice(-2));
            return { period: t("Last 7 nights"), chart: <MiniBars values={health.sleepMin} parts={sleepParts(health.sleepStages ?? [])} target={480} color="var(--chart-1)" />, value: latest == null ? "–" : hm(latest), unit: t("last night"), empty: latest == null && last(health.sleepMin) == null ? t("No sleep data") : undefined };
        }
        case "hrv": case "resting-hr": {
            if (!health) return undefined;
            const vals = (m.key === "hrv" ? health.hrv : health.restingHr).filter((v): v is number => v != null);
            return vals.length ? { period: t("Last 7 days"), chart: <Sparkline values={vals} color="var(--chart-1)" />, value: one(vals.at(-1)!), unit: m.key === "hrv" ? "ms" : "bpm" }
                : { period: t("Last 7 days"), chart: null, empty: t("No data from a health source") };
        }
        case "steps": {
            if (!health) return undefined;
            return { period: t("Last 7 days"), chart: <MiniBars values={health.steps} target={10_000} lastIsToday color="var(--chart-1)" />, value: health.steps.at(-1) == null ? undefined : one(health.steps.at(-1)!), unit: t("today") };
        }
        case "active-minutes": {
            if (!health) return undefined;
            const days = health.activeMinutes.filter((v): v is number => v != null);
            return days.length ? { period: t("Last 7 days"), chart: <MiniBars values={health.activeMinutes} lastIsToday color="var(--chart-1)" />, value: one(days.reduce((a, b) => a + b, 0)), unit: "min" }
                : { period: t("Last 7 days"), chart: null, empty: t("No data from a health source") };
        }
        case "cardio": {
            if (!cardio) return undefined;
            return { period: t("Distance, 8 weeks"), chart: <MiniBars values={cardio.weeklyKm} lastIsToday color="var(--chart-2)" />, value: one(cardio.weeklyKm.at(-1) ?? 0, 1), unit: t("km this week") };
        }
        case "heart-rate": case "vo2-max": case "spo2": case "respiratory-rate": {
            if (!health) return undefined;
            if (m.key === "heart-rate" && heart !== null) return heart && heartTile(heart);
            const [series, unit, decimals] = m.key === "heart-rate" ? [health.heartRate, t("bpm avg"), 0] as const
                : m.key === "vo2-max" ? [health.vo2Max, "ml/kg/min", 1] as const
                : m.key === "spo2" ? [health.spO2, "%", 1] as const
                : [health.respiratory, "breaths/min", 1] as const;
            const vals = series.filter((v): v is number => v != null);
            const period = m.key === "vo2-max" ? t("Last 90 days") : t("Last 7 days");
            // Only without a watch value: the two are never mixed.
            const estimate = m.key === "vo2-max" && !vals.length ? health.vo2MaxEstimate : null;
            if (estimate) return { period: t("Estimate from a run"), chart: null, value: one(estimate.value, 1), unit };
            return vals.length ? { period, chart: <Sparkline values={vals} color="var(--chart-1)" />, value: one(vals.at(-1)!, decimals), unit }
                : { period, chart: null, empty: t("No data from a health source") };
        }
        case "best-efforts": {
            if (!cardio) return undefined;
            const best = cardio.best;
            return best ? { period: `${best.label}, ${(cardio.bestSport ?? "").toLowerCase()}`, chart: <Sparkline values={cardio.bestProgression.map(s => -s)} color="var(--chart-2)" />, value: effortValue(best), unit: "best" }
                : { period: t("From your GPS activities"), chart: null, empty: t("No GPS activities yet") };
        }
    }
}

/**
 * The day the heart-rate tile draws, under the same keys as the day view, so opening it asks for nothing new.
 * Undefined while it loads; null without a day to draw (no readings this week, or the request failed): the tile then
 * shows the week's averages.
 */
function useHeartDay(o: Overview | undefined, today: string): HeartDay | null | undefined {
    const week = o?.health?.heartRate ?? [];
    const last = week.reduce<number>((b, v, i) => (v != null ? i : b), -1);
    const day = last < 0 ? null : shiftDate(today, last - week.length + 1);
    const readings = useLoad(day ? `hr-day:${day}` : null, () => getHeartRateDay(day!));
    const zones = useLoad(day ? "hr-zones" : null, getZones);
    if (!day || readings.error) return null;
    if (!readings.data || zones.loading) return undefined;
    if (readings.data.slots.length < 2) return null;
    return { day, readings: readings.data, bounds: zones.data ? zones.data.zones?.upperBounds ?? zones.data.automatic.upperBounds : null };
}

/** Insights: every metric as a tile, grouped. Each opens its own graph. */
function InsightsIndexPage() {
    const { data: o, failed, retry } = useOverview();
    const { preferences } = usePreferences();
    const hide = preferences.privacy.hideSensitiveNumbers;
    const showEnergy = preferences.modules.nutrition && preferences.feedback.energyBalance;
    const today = localToday();
    const { data: balance } = useLoad(showEnergy ? `energy-balance:${today}:8` : null, () => getEnergyBalance(today, today, 8));
    const heart = useHeartDay(o, today);
    const sections = SECTIONS.filter(s => !s.module || preferences.modules[s.module]);

    return (
        <div className="insights-index">
            <HeaderComponent title={t("Insights")} />
            <div className="page-body sections insights-index-body">
                {!o && failed ? <LoadFailed onRetry={retry}>{t("Couldn't load your insights.")}</LoadFailed> : sections.map(s => (
                    <section key={s.key} className="dash-section" aria-labelledby={`ins-${s.key}`}>
                        <SectionHeader id={`ins-${s.key}`} title={s.title} />
                        <TileGrid>
                            {METRICS.filter(m => m.section === s.key && (!m.module || preferences.modules[m.module])
                                && (m.key !== "energy-balance" || preferences.feedback.energyBalance)).map(m => {
                                const entry = tileFor(m, o, hide, balance, heart);
                                return (
                                    <div key={m.key} className="ui-tile-cell ui-tile-cell-metric">
                                        {entry ? <MetricTile title={entry.title ?? m.title} period={entry.period} chart={entry.chart} value={entry.value} unit={entry.unit} empty={entry.empty} to={entry.to ?? metricPath(m.key)} />
                                            : <SkeletonTile title={m.title} period={LOADING_PERIOD[m.key]} />}
                                    </div>
                                );
                            })}
                        </TileGrid>
                    </section>
                ))}
                {preferences.feedback.peerComparison && <HowYouCompare />}
                {/* Goals come after the charts: they're checked now and then, the charts every visit. */}
                {preferences.modules.goals && <GoalsSection />}
            </div>
        </div>
    );
}

export default InsightsIndexPage;
