import type { ComponentType } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { METRIC_BY_KEY, type MetricDef, type MetricKey } from "./metrics.ts";
import { EffortMetric, LiftsMetric, MusclesMetric, VolumeMetric, WorkoutsMetric } from "./pages/training.tsx";
import { BodyFatMetric, WeightMetric } from "./pages/body.tsx";
import { CaloriesMetric, ExpenditureMetric, MacrosMetric, ProteinMetric, ProteinPerKgMetric } from "./pages/nutrition.tsx";
import { HeartRateMetric, HrvMetric, RespiratoryRateMetric, RestingHrMetric, SleepMetric, Spo2Metric, StepsMetric, Vo2MaxMetric } from "./pages/recovery.tsx";
import { BestEffortsMetric, CardioMetric } from "./pages/cardio.tsx";
import { LoadMetric } from "./pages/load.tsx";
import { GearMetric } from "./pages/gear.tsx";
import EnergyBalancePage from "./pages/energyBalance.tsx";
import { DayPage } from "./pages/day.tsx";

const PAGES: Partial<Record<MetricKey, ComponentType<{ def: MetricDef }>>> = {
    workouts: WorkoutsMetric,
    volume: VolumeMetric,
    effort: EffortMetric,
    lifts: LiftsMetric,
    muscles: MusclesMetric,
    weight: WeightMetric,
    "body-fat": BodyFatMetric,
    calories: CaloriesMetric,
    macros: MacrosMetric,
    protein: ProteinMetric,
    "protein-per-kg": ProteinPerKgMetric,
    expenditure: ExpenditureMetric,
    "energy-balance": EnergyBalancePage,
    sleep: SleepMetric,
    hrv: HrvMetric,
    "resting-hr": RestingHrMetric,
    "heart-rate": HeartRateMetric,
    "vo2-max": Vo2MaxMetric,
    spo2: Spo2Metric,
    "respiratory-rate": RespiratoryRateMetric,
    steps: StepsMetric,
    cardio: CardioMetric,
    "best-efforts": BestEffortsMetric,
    gear: GearMetric,
    load: LoadMetric,
};

/** Metrics whose 1D view charts the inside of the day; the others show their month up to it. */
const DAY_METRICS = new Set<MetricKey>(["calories", "macros", "protein", "protein-per-kg", "lifts", "volume", "effort", "sleep", "heart-rate", "cardio", "best-efforts"]);

/** /insights/:metric(/:id): one metric's graph page; an unknown address goes back to the index. */
function MetricRoute() {
    const { metric } = useParams();
    const { preferences } = usePreferences();
    const oneDay = useSearchParams()[0].get("range") === "1D";
    // Records per month became the PRs page (the lifts page showing PRs).
    if (metric === "records") return <Navigate to="/insights/lifts?show=heaviest" replace />;
    const def = metric ? METRIC_BY_KEY[metric as MetricKey] : undefined;
    const Page = def ? (oneDay && DAY_METRICS.has(def.key) ? DayPage : PAGES[def.key]) : undefined;
    if (!def || !Page) return <Navigate to="/insights" replace />;
    if (def.module && !preferences.modules[def.module]) return <ModuleOffPage title={def.title} />;
    return <Page key={`${def.key}:${oneDay}`} def={def} />;
}

export default MetricRoute;
