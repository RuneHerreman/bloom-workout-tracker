import { useEffect, useState } from "react";
import { getFoods, getSavedMeals, peekFoods } from "../food/api.ts";
import type { SavedMealData } from "../food/types.ts";
import { carbPicks } from "./foodPicks.ts";
import { t } from "../../i18n/index.ts";

/** Ideas from your own foods for each carb target; with none that fit, the grams above are the advice. */
export default function MealPicks({ targets }: { targets: { label: string; carbs: number }[] }) {
    const [foods, setFoods] = useState(() => peekFoods() ?? []);
    const [meals, setMeals] = useState<SavedMealData[]>([]);
    useEffect(() => {
        getFoods().then(setFoods, () => {});
        getSavedMeals().then(setMeals, () => {});
    }, []);
    const rows = targets.map(target => ({ ...target, picks: carbPicks(target.carbs, meals, foods) })).filter(r => r.picks.length > 0);
    if (rows.length === 0) return null;
    return (
        <dl className="fuel-picks">
            {rows.map(row => (
                <div key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.picks.map(p => ("grams" in p ? `${p.grams} g ${p.name}` : `${p.times} × ${p.name}`)).join(` ${t("or")} `)}</dd>
                </div>
            ))}
        </dl>
    );
}
