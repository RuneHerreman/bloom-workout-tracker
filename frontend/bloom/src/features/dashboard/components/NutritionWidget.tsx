import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import GeneralWidget from "./GeneralWidget.tsx";
import WidgetHeader from "./WidgetHeader.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { localToday } from "../../body/api.ts";
import { getFoodDay, getTargets } from "../../food/api.ts";
import { fill, formatGrams, formatKcal } from "../../food/foodMath.ts";
import type { NutrientsData, NutritionTargetsData } from "../../food/types.ts";

const R = 42;
const C = 2 * Math.PI * R;

const MACROS = [
    { key: "proteinG", label: "Protein", cls: "protein" },
    { key: "carbsG", label: "Carbs", cls: "carbs" },
    { key: "fatG", label: "Fat", cls: "fat" },
] as const;

/**
 * Today's food at a glance: calories eaten against the target as a ring (with what's left), the three macros as bars.
 * Going over just fills the ring: no red (Bloom learns from what you ate, it doesn't grade it).
 */
function NutritionWidget() {
    const today = localToday();
    const [day, setDay] = useState<{ totals: NutrientsData; targets: NutritionTargetsData | null } | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let live = true;
        Promise.all([getFoodDay(today), getTargets(today)])
            .then(([d, t]) => { if (live) setDay({ totals: d.totals, targets: t }); })
            .catch(() => { if (live) setFailed(true); });
        return () => { live = false; };
    }, [today]);

    const totals = day?.totals;
    const targets = day?.targets ?? null;
    const left = totals && targets ? targets.kcal - totals.kcal : null;

    return (
        <GeneralWidget
            className="nutrition-widget"
            header={<WidgetHeader title="Today's food" action={<Link to="/food" className="widget-link">Food log →</Link>} />}
            content={
                failed ? (
                    <p className="nutrition-widget-empty">Couldn't load today's food.</p>
                ) : !totals ? (
                    <Skeleton height="6.5rem" radius="var(--radius-md)" />
                ) : (
                    <div className="nutrition-widget-body">
                        <div className="nutrition-ring">
                            <svg viewBox="0 0 100 100" aria-hidden>
                                <circle className="nutrition-ring-track" cx="50" cy="50" r={R} />
                                {totals.kcal > 0 && (
                                    <circle className="nutrition-ring-fill" cx="50" cy="50" r={R} transform="rotate(-90 50 50)"
                                        strokeDasharray={`${C * (targets ? fill(totals.kcal, targets.kcal) : 1)} ${C}`} />
                                )}
                            </svg>
                            <p className="nutrition-ring-text">
                                <b>{formatKcal(totals.kcal)}</b>
                                <span>{targets ? `of ${formatKcal(targets.kcal)} kcal` : "kcal"}</span>
                            </p>
                        </div>
                        <div className="nutrition-widget-side">
                            <p className="nutrition-left">
                                {left == null
                                    ? <Link to="/food?targets=set" className="widget-link">Set targets</Link>
                                    : left >= 0 ? <><b>{formatKcal(left)}</b> kcal left</> : <><b>{formatKcal(-left)}</b> kcal over</>}
                            </p>
                            <ul className="nutrition-macros">
                                {MACROS.map(m => (
                                    <li key={m.key} className={m.cls}>
                                        <span className="nutrition-macro-head">
                                            <span>{m.label}</span>
                                            <span><b>{formatGrams(totals[m.key])}</b>{targets ? ` / ${formatGrams(targets[m.key])}` : ""} g</span>
                                        </span>
                                        <span className="nutrition-bar" aria-hidden>
                                            <span style={{ width: `${(targets ? fill(totals[m.key], targets[m.key]) : 0) * 100}%` }} />
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )
            }
        />
    );
}

export default NutritionWidget;
