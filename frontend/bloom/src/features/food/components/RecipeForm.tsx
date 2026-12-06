import { useMemo, useState, type FormEvent } from "react";
import { Search, X } from "lucide-react";
import type { FoodData, NutrientsData } from "../../../assets/js/data/apiTypes.ts";
import { createRecipe, updateRecipe } from "../api.ts";
import { formatKcal, parseAmount, recipePer100G } from "../foodMath.ts";
import NumberField from "./NumberField.tsx";
import NutrientLine from "./NutrientLine.tsx";

interface RecipeFormProps {
    /** The recipe to change; empty for a new one. */
    recipe?: FoodData;
    /** Your foods that can go in (not other recipes). */
    foods: readonly FoodData[];
    onSaved: (recipe: FoodData) => void;
    onCancel: () => void;
    /** Deletes the recipe being edited. Entries already logged keep their numbers. */
    onDelete?: () => Promise<void>;
}

interface Row { food: FoodData; grams: string }

const MAX_INGREDIENTS = 50;

/**
 * A recipe: foods and how much of each, plus the weight once cooked or how many servings it makes. Its values per
 * 100 g are worked out from the ingredients, here as a preview and on the server for real.
 */
function RecipeForm({ recipe, foods, onSaved, onCancel, onDelete }: RecipeFormProps) {
    const byId = useMemo(() => new Map(foods.map(f => [f.id, f])), [foods]);
    const start = recipe?.recipe;
    const [name, setName] = useState(recipe?.name ?? "");
    const [rows, setRows] = useState<Row[]>(() => (start?.ingredients ?? [])
        .flatMap(i => { const food = byId.get(i.foodId); return food ? [{ food, grams: String(i.grams) }] : []; }));
    const missing = (start?.ingredients.length ?? 0) - rows.length;
    const [cooked, setCooked] = useState(start?.cookedGrams != null ? String(start.cookedGrams) : "");
    const [servings, setServings] = useState(start?.servings != null ? String(start.servings) : "");
    const [query, setQuery] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    const q = query.trim().toLowerCase();
    const options = q
        ? foods.filter(f => !rows.some(r => r.food.id === f.id)
            && (f.name.toLowerCase().includes(q) || (f.brand?.toLowerCase().includes(q) ?? false))).slice(0, 6)
        : [];

    const amounts = rows.map(r => parseAmount(r.grams));
    const valid = amounts.every(a => a !== null && !Number.isNaN(a) && a > 0);
    const cookedGrams = parseAmount(cooked);
    const servingCount = parseAmount(servings);
    const ingredientGrams = valid ? amounts.reduce<number>((s, a) => s + (a as number), 0) : 0;
    const total = cookedGrams && !Number.isNaN(cookedGrams) && cookedGrams > 0 ? cookedGrams : ingredientGrams;
    const per100G: NutrientsData | null = valid && rows.length > 0 && total > 0
        ? recipePer100G(rows.map((r, i) => ({ per100G: r.food.per100G, grams: amounts[i] as number })), total)
        : null;

    function add(food: FoodData) {
        setRows(list => [...list, { food, grams: food.servings[0] ? String(food.servings[0].grams) : "100" }]);
        setQuery("");
    }

    async function remove() {
        if (!onDelete || saving) return;
        if (!confirmDelete) { setConfirmDelete(true); return; }
        setSaving(true);
        try {
            await onDelete();
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't delete the recipe, try again.");
            setSaving(false);
        }
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        if (!name.trim()) { setError("Give the recipe a name."); return; }
        if (rows.length === 0) { setError("Add at least one ingredient."); return; }
        if (!valid) { setError("Each ingredient needs its weight in grams."); return; }
        if (cooked.trim() && (cookedGrams === null || Number.isNaN(cookedGrams) || cookedGrams <= 0)) {
            setError("The cooked weight must be a number of grams, or left empty.");
            return;
        }
        if (servings.trim() && (servingCount === null || !Number.isInteger(servingCount) || servingCount < 1 || servingCount > 100)) {
            setError("Servings is a whole number from 1 to 100, or left empty.");
            return;
        }
        if (per100G && (per100G.kcal > 900 || per100G.proteinG + per100G.carbsG + per100G.fatG > 105)) {
            setError("With that cooked weight 100 g would hold more than 900 kcal or 100 g of macros. Check the cooked weight.");
            return;
        }
        setError(null);
        setSaving(true);
        const body = {
            name: name.trim(),
            ingredients: rows.map((r, i) => ({ foodId: r.food.id, grams: amounts[i] as number })),
            cookedGrams: cooked.trim() ? cookedGrams : null,
            servings: servings.trim() ? servingCount : null,
        };
        try {
            onSaved(recipe ? await updateRecipe(recipe.id, body) : await createRecipe(body));
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save the recipe, try again.");
            setSaving(false);
        }
    }

    return (
        <form className="food-form" onSubmit={submit} noValidate>
            {missing > 0 && (
                <p className="food-notice" role="status">
                    {missing === 1 ? "One ingredient is" : `${missing} ingredients are`} no longer in your foods; saving leaves {missing === 1 ? "it" : "them"} out.
                </p>
            )}
            <label className="tool-field">
                <span>Name</span>
                <input type="text" value={name} maxLength={120} placeholder="Bolognese" onChange={e => setName(e.target.value)} autoFocus={!recipe} />
            </label>

            <fieldset className="food-fieldset">
                <legend>Ingredients</legend>
                {rows.length > 0 && (
                    <ul className="food-ingredients">
                        {rows.map((r, i) => (
                            <li key={r.food.id} className="food-ingredient">
                                <span className="food-ingredient-name">{r.food.name}{r.food.brand && <span className="food-muted"> · {r.food.brand}</span>}</span>
                                <label className="tool-field">
                                    <span className="sr-only">Grams of {r.food.name}</span>
                                    <span className="tool-input-unit">
                                        <input type="text" inputMode="decimal" autoComplete="off" value={r.grams}
                                            onChange={e => setRows(list => list.map((x, j) => (j === i ? { ...x, grams: e.target.value } : x)))} />
                                        <span aria-hidden>g</span>
                                    </span>
                                </label>
                                <button type="button" className="food-icon-btn" aria-label={`Remove ${r.food.name}`}
                                    onClick={() => setRows(list => list.filter((_, j) => j !== i))}>
                                    <X size={15} />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {rows.length < MAX_INGREDIENTS && (
                    <label className="food-search">
                        <Search size={15} aria-hidden />
                        <span className="sr-only">Add an ingredient from your foods</span>
                        <input type="search" value={query} placeholder="Add an ingredient from your foods" autoFocus={!!recipe}
                            onChange={e => setQuery(e.target.value)} />
                    </label>
                )}
                {options.length > 0 && (
                    <ul className="food-pick-list" aria-label="Matching foods">
                        {options.map(f => (
                            <li key={f.id}>
                                <button type="button" className="food-pick-item" onClick={() => add(f)}>
                                    <span className="food-pick-name">{f.name}{f.brand && <span className="food-muted"> · {f.brand}</span>}</span>
                                    <span className="food-muted">{formatKcal(f.per100G.kcal)} kcal / 100 g</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {q && options.length === 0 && (
                    <p className="tool-hint">No food of yours matches “{query.trim()}”. Add it as a food first.</p>
                )}
            </fieldset>

            <div className="tool-field-row">
                <NumberField label="Weight once cooked" note="optional" unit="g" value={cooked} onChange={setCooked}
                    placeholder={ingredientGrams > 0 ? String(Math.round(ingredientGrams)) : "—"} />
                <NumberField label="Servings" note="optional" unit="×" value={servings} onChange={setServings} placeholder="—" />
            </div>

            <p className="food-preview" aria-live="polite">
                {per100G ? (
                    <>
                        <span className="food-muted">Per 100 g</span> <NutrientLine n={per100G} />
                        {servingCount && Number.isInteger(servingCount) && servingCount > 0 ? (
                            <span className="food-muted food-recipe-serving"> · one serving is {Math.round((total / servingCount) * 10) / 10} g</span>
                        ) : null}
                    </>
                ) : <span className="food-muted">Add ingredients with their weights to see what 100 g holds.</span>}
            </p>

            {error && <p className="food-error" role="alert">{error}</p>}
            {confirmDelete && <p className="tool-hint" role="status">Entries you already logged keep their numbers. Tap again to delete.</p>}
            <div className="food-actions">
                {onDelete && (
                    <button type="button" className="food-text-btn food-danger" onClick={remove} disabled={saving}>
                        {confirmDelete ? "Delete for good" : "Delete recipe"}
                    </button>
                )}
                <button type="button" className="food-text-btn" onClick={onCancel}>Cancel</button>
                <button type="submit" className="button-component green food-primary" disabled={saving}>
                    {saving ? "Saving…" : recipe ? "Save recipe" : "Add recipe"}
                </button>
            </div>
        </form>
    );
}

export default RecipeForm;
