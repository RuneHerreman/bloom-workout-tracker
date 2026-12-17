import { useEffect, useState } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { NutrientsData, NutrientSummaryData, NutrientTargetsData, NutritionTargetsData } from "../types.ts";
import { getNutrientSummary, getNutrientTargets } from "../api.ts";
import NutrientTargetsEditor from "./NutrientTargetsEditor.tsx";
import NutrientBreakdown from "./NutrientBreakdown.tsx";
import { ScopeSwitch } from "./FoodFacts.tsx";
import { locale } from "../../../i18n/index.ts";

const SPANS = [{ value: "day", label: "Day" }, { value: "week", label: "Week" }] as const;

interface NutrientsDialogProps {
    /** The day's label ("Today", "Mon 7 Dec"). */
    dayLabel: string;
    /** The Monday of that day's week, yyyy-MM-dd. */
    monday: string;
    totals: NutrientsData;
    coverage: Record<string, number> | null | undefined;
    /** The day's calorie and macro targets. */
    targets: NutritionTargetsData | null;
    /** The day shown (yyyy-MM-dd): whose nutrient goals and limits the bars use. */
    date: string;
    /** The client's today: your own nutrient targets apply from it on. */
    today: string;
    onClose: () => void;
}

/** Every nutrient of the day, or of the average logged day of its week (MacroFactor's nutrient overview). */
function NutrientsDialog({ dayLabel, monday, totals, coverage, targets, date, today, onClose }: NutrientsDialogProps) {
    const [editing, setEditing] = useState(false);
    const [own, setOwn] = useState<NutrientTargetsData | null>(null);
    const [version, setVersion] = useState(0);
    const [span, setSpan] = useState<"day" | "week">("day");
    const [week, setWeek] = useState<NutrientSummaryData | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (span !== "week") return;
        let live = true;
        getNutrientSummary(monday, addDays(monday, 6))
            .then(s => { if (live) setWeek(s); })
            .catch(() => { if (live) setError("Couldn't load the week."); });
        return () => { live = false; };
    }, [span, monday]);

    useEffect(() => {
        let live = true;
        getNutrientTargets(today).then(t => { if (live) setOwn(t); }).catch(() => {});
        return () => { live = false; };
    }, [today, version]);

    const shown = span === "day" ? { n: totals, cover: coverage ?? {} } : week ? { n: week.average, cover: week.coverage } : null;
    const range = `${short(monday)} – ${short(addDays(monday, 6))}`;
    const subtitle = span === "day" ? dayLabel
        : week ? (week.loggedDays === 0 ? `Nothing logged, ${range}` : `Average of ${week.loggedDays} logged ${week.loggedDays === 1 ? "day" : "days"}, ${range}`)
        : range;

    return (
        <Overlay title={editing ? "Nutrient targets" : "Nutrients"} subtitle={editing ? "From today on" : subtitle} onClose={onClose}
            panelClassName="food-dialog food-nutrients-dialog">
            {editing && own ? (
                <NutrientTargetsEditor targets={own} from={today} onCancel={() => setEditing(false)}
                    onSaved={t => { setOwn(t); setVersion(v => v + 1); setEditing(false); }} />
            ) : (
                <>
                    <div className="food-nutrients-bar-row">
                        <ScopeSwitch label="Show" options={SPANS} value={span} onChange={setSpan} />
                        {/* Off in the settings (or not loaded): the bars show amounts only and there's nothing to edit. */}
                        {own && <button type="button" className="food-text-btn" onClick={() => setEditing(true)}>Edit targets</button>}
                    </div>
                    {error && <p className="food-error" role="alert">{error}</p>}
                    {shown ? <NutrientBreakdown key={version} n={shown.n} coverage={shown.cover} targets={targets} date={date} headingId="food-nutrients" />
                        : !error && <p className="tool-hint">Loading…</p>}
                </>
            )}
        </Overlay>
    );
}

function addDays(iso: string, days: number): string {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

const short = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale(), { day: "numeric", month: "short", timeZone: "UTC" });

export default NutrientsDialog;
