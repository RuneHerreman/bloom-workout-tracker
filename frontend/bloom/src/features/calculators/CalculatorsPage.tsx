import { lazy, Suspense, type ComponentType } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { CALCULATORS, type CalculatorTab } from "./calculatorTabs.ts";
import { t } from "../../i18n/index.ts";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tools-shared.css";
import "../tool-pages/tool-pages.css";

const VIEWS: Record<CalculatorTab, ComponentType> = {
    macros: lazy(() => import("../tool-pages/macros/MacroCalculator.tsx")),
    fuel: lazy(() => import("../cardio-fuel/FuelCalculator.tsx")),
    "1rm": lazy(() => import("../tool-pages/1-RM/OneRepMaxCalculator.tsx")),
};

/** The sums you do quickly, a tab each: macros, fuel for a run or ride, a 1RM. A tab whose setting is off isn't there. */
export default function CalculatorsPage() {
    const { tab } = useParams();
    const navigate = useNavigate();
    const { preferences } = usePreferences();
    const shown = CALCULATORS.filter(c => c.on(preferences)), asked = CALCULATORS.find(c => c.tab === tab);
    if (!asked) return <Navigate to={`/calculators/${shown[0]!.tab}`} replace />;
    if (!shown.includes(asked)) return <ModuleOffPage setting={asked.setting!} title={asked.label} />;
    const View = VIEWS[asked.tab];
    return (
        <div className="insights-page tool-page">
            <PageHeader title={t("Calculators")} />
            {shown.length > 1 && (
                <div className="calculator-tabs">
                    <Segmented label={t("Calculators")} tabs value={asked.tab} onChange={next => void navigate(`/calculators/${next}`, { replace: true })} options={shown.map(c => ({ value: c.tab, label: c.label }))} />
                </div>
            )}
            <Suspense fallback={<div className="page-body"><SkeletonRows count={2} height="12rem" gap="var(--grid-gap)" label={t("Loading")} /></div>}><View /></Suspense>
        </div>
    );
}
