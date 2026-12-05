import { useEffect, useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { FoodDayData, FoodEntryData, ServingSizeData } from "../../../assets/js/data/apiTypes.ts";
import { deleteFoodEntry, getFoods, updateFoodEntry } from "../api.ts";
import { gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "../foodMath.ts";
import AmountFields from "./AmountFields.tsx";
import MealPicker from "./MealPicker.tsx";
import NumberField from "./NumberField.tsx";
import NutrientLine from "./NutrientLine.tsx";

interface EntryDialogProps {
    date: string;
    entry: FoodEntryData;
    onClose: () => void;
    onChanged: (day: FoodDayData) => void;
}

const str = (n: number | null | undefined) => (n == null ? "" : String(n));

/** Change how much (or which meal), or a quick add's totals; or remove the entry. */
function EntryDialog({ date, entry, onClose, onChanged }: EntryDialogProps) {
    const quick = entry.foodId == null;
    const [meal, setMeal] = useState(entry.meal);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    // Food entries: the portion it was logged in, plus the food's own servings if it still exists.
    const logged: ServingSizeData | null = entry.servingName && entry.servingCount && entry.grams
        ? { name: entry.servingName, grams: Math.round((entry.grams / entry.servingCount) * 10) / 10 }
        : null;
    const [servings, setServings] = useState<ServingSizeData[]>(logged ? [logged] : []);
    const [unit, setUnit] = useState<AmountUnit>(logged ? { kind: "serving", serving: logged } : { kind: "grams" });
    const [quantity, setQuantity] = useState(logged ? str(entry.servingCount) : str(entry.grams));
    useEffect(() => {
        if (quick) return;
        getFoods().then(foods => {
            const food = foods.find(f => f.id === entry.foodId);
            if (food) setServings(list => [...list, ...food.servings.filter(s => !list.some(x => x.name === s.name))]);
        }).catch(() => { /* the logged portion and grams are enough */ });
    }, [quick, entry.foodId]);

    // Quick adds: the totals themselves.
    const [name, setName] = useState(entry.name);
    const [kcal, setKcal] = useState(str(entry.nutrients.kcal));
    const [protein, setProtein] = useState(str(entry.nutrients.proteinG));
    const [carbs, setCarbs] = useState(str(entry.nutrients.carbsG));
    const [fat, setFat] = useState(str(entry.nutrients.fatG));

    const q = parseAmount(quantity);
    const grams = !quick && q !== null && !Number.isNaN(q) && q > 0 ? gramsFor(q, unit) : null;
    const preview = grams !== null && entry.per100G ? nutrientsFor(entry.per100G, grams) : null;

    async function save(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        let body;
        if (quick) {
            const k = parseAmount(kcal);
            const macros = [protein, carbs, fat].map(v => parseAmount(v) ?? 0);
            if (k === null || Number.isNaN(k) || macros.some(Number.isNaN)) { setError("Enter the calories, and numbers for the macros."); return; }
            body = { meal, name: name.trim() || null, nutrients: { kcal: k, proteinG: macros[0], carbsG: macros[1], fatG: macros[2], fibreG: entry.nutrients.fibreG ?? null } };
        } else {
            if (grams === null || grams > 10_000) { setError("Enter how much you had."); return; }
            body = unit.kind === "serving"
                ? { meal, grams, servingName: unit.serving.name, servingCount: q }
                : { meal, grams, servingName: null, servingCount: null };
        }
        setError(null);
        setBusy(true);
        try {
            onChanged((await updateFoodEntry(date, entry.id, body)).day);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save, try again.");
            setBusy(false);
        }
    }

    async function remove() {
        if (busy) return;
        setBusy(true);
        try {
            onChanged(await deleteFoodEntry(date, entry.id));
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't remove it, try again.");
            setBusy(false);
        }
    }

    return (
        <Overlay title={entry.name} subtitle={entry.brand ?? (quick ? "Quick add" : undefined)} onClose={onClose} panelClassName="food-dialog">
            <form className="food-form" onSubmit={save} noValidate>
                {quick ? (
                    <>
                        <label className="tool-field">
                            <span>What</span>
                            <input type="text" value={name} maxLength={120} onChange={e => setName(e.target.value)} />
                        </label>
                        <div className="food-macro-fields">
                            <NumberField label="Calories" unit="kcal" value={kcal} onChange={setKcal} />
                            <NumberField label="Protein" unit="g" value={protein} onChange={setProtein} />
                            <NumberField label="Carbs" unit="g" value={carbs} onChange={setCarbs} />
                            <NumberField label="Fat" unit="g" value={fat} onChange={setFat} />
                        </div>
                    </>
                ) : (
                    <>
                        <AmountFields quantity={quantity} onQuantity={setQuantity} unit={unit} servings={servings} onUnit={u => {
                            setUnit(u);
                            setQuantity(u.kind === "grams" ? str(grams ?? entry.grams) : "1");
                        }} />
                        <p className="food-preview" aria-live="polite">
                            {preview ? <NutrientLine n={preview} /> : <span className="food-muted">Enter an amount to see what it adds.</span>}
                        </p>
                    </>
                )}
                <MealPicker value={meal} onChange={setMeal} />
                {error && <p className="food-error" role="alert">{error}</p>}
                <div className="food-actions food-actions-split">
                    <button type="button" className="food-text-btn food-danger" onClick={remove} disabled={busy}>Remove</button>
                    <button type="submit" className="button-component green food-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                </div>
            </form>
        </Overlay>
    );
}

export default EntryDialog;
