import type { GetExerciseSeriesOutput } from "../api.ts";
import { metricPath } from "../metrics.ts";
import Picker from "./Picker.tsx";
import FilterMenu from "../../../components/ui/FilterMenu.tsx";
import { useSearchParams } from "react-router-dom";
import { PARTS, partOf, TOTALS } from "./exerciseChoice.ts";
import { barExercises, useRecentPicks } from "./recentPicks.ts";
import { t, tn } from "../../../i18n/index.ts";

/**
 * The exercises you looked up last in a bar; every other one, and the totals, behind its search button. Next to it which
 * logs count, when there are everyday ones (`kinds`).
 */
function ExercisePicker({ data, total, kinds }: { data: GetExerciseSeriesOutput; total?: string; kinds: boolean }) {
    const [params, setParams] = useSearchParams();
    const { recent, addRecent } = useRecentPicks();
    const items = data.exercises.map(e => ({ id: e.exerciseId, name: e.name, meta: tn(e.sessions, "{count} session", "{count} sessions") }));
    if (!items.length) return null;
    return (
        <div className="metric-picker-row">
            <Picker base={metricPath("exercises")} selected={total ?? data.selected} allLabel={t("All exercises")} items={items}
                bar={barExercises(items, recent, data.selected)} onFound={addRecent}
                totals={TOTALS.filter(x => data.exercises.some(e => e.measure === x.measure)).map(x => ({ id: x.id, name: x.label }))} />
            {kinds && (
                <FilterMenu single setting iconOnly usual="all" label={t("Activity")} options={PARTS} selected={[partOf(params, true)]}
                    onChange={v => v[0] && setParams(prev => { const n = new URLSearchParams(prev); n.set("kind", v[0]); return n; }, { replace: true })} />
            )}
        </div>
    );
}

export default ExercisePicker;
