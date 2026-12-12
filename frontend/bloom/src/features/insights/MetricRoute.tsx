import type { ComponentType } from "react";
import { Navigate, useParams } from "react-router-dom";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { METRIC_BY_KEY, type MetricDef, type MetricKey } from "./metrics.ts";
import { EffortMetric, LiftsMetric, MusclesMetric, RecordsMetric, VolumeMetric, WorkoutsMetric } from "./pages/training.tsx";
import { BodyFatMetric, WeightMetric } from "./pages/body.tsx";
import { CaloriesMetric, EnergyBalanceMetric, ExpenditureMetric, MacrosMetric, ProteinMetric, ProteinPerKgMetric } from "./pages/nutrition.tsx";
import { HeartRateMetric, HrvMetric, RespiratoryRateMetric, RestingHrMetric, SleepMetric, Spo2Metric, StepsMetric, Vo2MaxMetric } from "./pages/recovery.tsx";
import { BestEffortsMetric, CardioMetric } from "./pages/cardio.tsx";
import { LoadMetric } from "./pages/load.tsx";
import { GearMetric } from "./pages/gear.tsx";

const PAGES: Partial<Record<MetricKey, ComponentType<{ def: MetricDef }>>> = {
    workouts: WorkoutsMetric,
    volume: VolumeMetric,
    effort: EffortMetric,
    records: RecordsMetric,
    lifts: LiftsMetric,
    muscles: MusclesMetric,
    weight: WeightMetric,
    "body-fat": BodyFatMetric,
    calories: CaloriesMetric,
    macros: MacrosMetric,
    protein: ProteinMetric,
    "protein-per-kg": ProteinPerKgMetric,
    expenditure: ExpenditureMetric,
    "energy-balance": EnergyBalanceMetric,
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

/** /insights/:metric(/:id): one metric's graph page; an unknown address goes back to the index. */
function MetricRoute() {
    const { metric } = useParams();
    const { preferences } = usePreferences();
    const def = metric ? METRIC_BY_KEY[metric as MetricKey] : undefined;
    const Page = def ? PAGES[def.key] : undefined;
    if (!def || !Page) return <Navigate to="/insights" replace />;
    if (def.module && !preferences.modules[def.module]) return <ModuleOffPage title={def.title} />;
    return <Page key={def.key} def={def} />;
}

export default MetricRoute;
