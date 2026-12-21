import { useEffect, useState } from "react";
import { getFoods, getSavedMeals, peekFoods } from "../food/api.ts";
import type { SavedMealData } from "../food/types.ts";
import { carbPicks } from "./foodPicks.ts";
import { t } from "../../i18n/index.ts";

/** Ideas from your own foods and meals for a carb target ("120 g rice or 2 × Oats"); null when none fit. */
export function useMealIdeas(): (carbs: number) => string | null {
    const [foods, setFoods] = useState(() => peekFoods() ?? []);
    const [meals, setMeals] = useState<SavedMealData[]>([]);
    useEffect(() => {
        getFoods().then(setFoods, () => {});
        getSavedMeals().then(setMeals, () => {});
    }, []);
    return carbs => {
        const picks = carbPicks(carbs, meals, foods);
        return picks.length ? picks.map(p => ("grams" in p ? `${p.grams} g ${p.name}` : `${p.times} × ${p.name}`)).join(` ${t("or")} `) : null;
    };
}
