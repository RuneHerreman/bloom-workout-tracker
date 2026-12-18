import { useState, type FormEvent } from "react";
import { Pencil } from "../../../components/icons/index.tsx";
import type { FoodData, NutrientsData, NutritionTargetsData, RecentFoodData, RecipeData, ServingSizeData } from "../types.ts";
import { defaultServing, gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "../foodMath.ts";
import AmountFields from "./AmountFields.tsx";
import NewPortionFields from "./NewPortionFields.tsx";
import FoodDetail, { RoundAction } from "./FoodDetail.tsx";
import { t } from "../../../i18n/index.ts";
import { foodItem, logLabel, type PlateItem, type PlateSum } from "./plate.ts";

interface AmountFormProps {
    food: FoodData;
    /** Last time's amount, to start from. */
    last?: RecentFoodData;
    /** Something on the plate is being logged. */
    busy: boolean;
    plate: PlateSum;
    /** Why logging the plate failed. */
    error: string | null;
    /** The day so far with the plate: where it ends up with this food too. */
    day: NutrientsData;
    targets: NutritionTargetsData | null;
    onAdd: (item: PlateItem) => void;
    /** Log this with whatever is on the plate. */
    onLog: (item: PlateItem) => void;
    /** Adds a portion to the food and returns it as saved; a recipe's portions come from its ingredients. */
    onAddPortion?: (portion: ServingSizeData) => Promise<ServingSizeData>;
    /** Open the food (or recipe) itself to change its values; left out, there's no Edit. */
    onEdit?: () => void;
    onBack: () => void;
    /** The day the food goes on (yyyy-MM-dd). */
    date: string;
    /** Picking for the recipe or meal editor: one action, "Add", instead of plate and log. */
    picking?: boolean;
}

/** A food: its numbers for the amount picked, what that does to the day, and a bottom bar with the amount and the two actions. */
function AmountForm({ food, last, busy, plate, error: plateError, day, targets, date, onAdd, onLog, onAddPortion, onEdit, onBack, picking }: AmountFormProps) {
    const first = defaultServing(food.servings);
    const lastServing = last?.servingName ? food.servings.find(s => s.name === last.servingName) : undefined;
    const [unit, setUnit] = useState<AmountUnit>(
        lastServing ? { kind: "serving", serving: lastServing } : last ? { kind: "grams" } : first ? { kind: "serving", serving: first } : { kind: "grams" });
    const [quantity, setQuantity] = useState(
        lastServing && last?.servingCount ? String(last.servingCount) : last ? String(last.grams) : first ? "1" : "100");
    const [tried, setTried] = useState(false);
    const [addingPortion, setAddingPortion] = useState(false);

    async function addPortion(portion: ServingSizeData) {
        const serving = await onAddPortion!(portion);
        setUnit({ kind: "serving", serving });
        setQuantity("1");
        setAddingPortion(false);
    }

    const q = parseAmount(quantity);
    const grams = q !== null && !Number.isNaN(q) && q > 0 ? gramsFor(q, unit) : null;
    const preview = grams !== null ? nutrientsFor(food.per100G, grams) : null;
    const amountError = grams === null || grams > 10_000 ? t("Enter how much you had.") : null;
    const shown = preview ?? nutrientsFor(food.per100G, 0);

    function item(): PlateItem | null {
        if (amountError || grams === null || q === null) { setTried(true); return null; }
        return foodItem(food, q, unit);
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        const it = item();
        if (it) onLog(it);
    }

    const count = plate.count + (amountError ? 0 : 1);
    return (
        <FoodDetail name={food.name} brand={food.brand} onBack={onBack} n={shown} day={day} targets={targets} date={date} onSubmit={submit}
            breakdownId="food-detail-nutrients"
            actions={onEdit && <RoundAction icon={<Pencil size={18} />} label={food.recipe ? t("Edit recipe") : t("Edit food")} onClick={onEdit} />}
            after={food.recipe && <RecipeInstructions recipe={food.recipe} />}
            foot={addingPortion && onAddPortion ? (
                <NewPortionFields existing={food.servings} onSave={addPortion} onCancel={() => setAddingPortion(false)}
                    initialName={food.servings.length === 0 ? t("piece") : undefined}
                    question={food.servings.length === 0 ? t("About how much does one weigh?") : undefined} />
            ) : <>
                {plateError && <p className="food-error" role="alert">{plateError}</p>}
                <AmountFields quantity={quantity} onQuantity={setQuantity} unit={unit} error={tried ? amountError : null} onUnit={u => {
                    setUnit(u);
                    setQuantity(u.kind === "grams" ? String(grams ?? 100) : "1");
                }} servings={food.servings} onNewPortion={onAddPortion && (() => setAddingPortion(true))} />
                <div className="food-foot-buttons">
                    {picking ? (
                        <button type="submit" className="button-component green food-primary" disabled={busy}>{t("Add")}</button>
                    ) : <>
                        <button type="button" className="button-component modern food-primary" disabled={busy} onClick={() => { const it = item(); if (it) onAdd(it); }}>
                            {t("Add to plate")}
                        </button>
                        <button type="submit" className="button-component green food-primary" disabled={busy}>
                            {busy ? t("Logging…") : logLabel(count, plate.kcal + (amountError ? 0 : shown.kcal))}
                        </button>
                    </>}
                </div>
            </>} />
    );
}

/** A recipe's own words: what it is and how to make it. */
function RecipeInstructions({ recipe }: { recipe: RecipeData }) {
    if (!recipe.description && (recipe.steps ?? []).length === 0) return null;
    return (
        <section className="food-recipe-steps" aria-label={t("Steps")}>
            {recipe.description && <p>{recipe.description}</p>}
            {(recipe.steps ?? []).length > 0 && (
                <>
                    <h3 className="food-section-title">{t("Steps")}</h3>
                    <ol>{recipe.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
                </>
            )}
        </section>
    );
}

export default AmountForm;
