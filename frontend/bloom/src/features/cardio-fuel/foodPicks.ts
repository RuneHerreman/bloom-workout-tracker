import type { FoodData, SavedMealData } from "../food/types.ts";

/** Your foods and recipes whose portion reads as a gel or a bottle: 10 to 80 g of carbs. */
export const gelOptions = (foods: FoodData[]) => foods.flatMap(food => {
    const serving = food.servings[0];
    const grams = serving ? Math.round(food.per100G.carbsG * serving.grams / 100) : 0;
    return grams >= 10 && grams <= 80 ? [{ id: food.id, grams, name: food.name }] : [];
});

export type Pick = { name: string; grams: number } | { name: string; times: number };

/** Up to three of your own meals and foods that cover `carbs` in an edible amount. */
export function carbPicks(carbs: number, meals: SavedMealData[], foods: FoodData[]): Pick[] {
    const fromMeals: Pick[] = meals.flatMap(meal => {
        const { kcal, carbsG } = meal.totals;
        const times = carbsG > 0 ? Math.round(carbs / carbsG * 2) / 2 : 0;
        return carbsG * 4 >= kcal * 0.6 && times >= 0.5 && times <= 3 ? [{ name: meal.name, times }] : [];
    });
    // Gels and drinks are for on the move, not for a meal.
    const gels = new Set(gelOptions(foods).map(g => g.id));
    const fromFoods: Pick[] = foods
        .filter(f => !gels.has(f.id))
        .filter(f => f.per100G.carbsG >= 15 && f.per100G.carbsG * 4 >= f.per100G.kcal * 0.6)
        .sort((a, b) => b.per100G.carbsG - a.per100G.carbsG)
        .flatMap(f => {
            const grams = Math.round(carbs / f.per100G.carbsG * 100 / 10) * 10;
            return grams <= 400 ? [{ name: f.name, grams }] : [];
        });
    return [...fromMeals, ...fromFoods].slice(0, 3);
}
