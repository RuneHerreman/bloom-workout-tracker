import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import type { FoodBody, FoodData } from "../../../assets/js/data/apiTypes.ts";
import { parseAmount } from "../foodMath.ts";
import NumberField from "./NumberField.tsx";

interface FoodFormProps {
    /** The food to change; empty for a new one. */
    food?: FoodData;
    /** Prefills the name of a new food (what was typed in the search). */
    initialName?: string;
    onSave: (body: FoodBody) => Promise<void>;
    onCancel: () => void;
    /** Deletes the food being edited. Entries already logged keep their numbers. */
    onDelete?: () => Promise<void>;
}

const str = (n: number | null | undefined) => (n == null ? "" : String(n));

/** Name, brand, nutrients per 100 g and the portions a food comes in. */
function FoodForm({ food, initialName = "", onSave, onCancel, onDelete }: FoodFormProps) {
    const [name, setName] = useState(food?.name ?? initialName);
    const [brand, setBrand] = useState(food?.brand ?? "");
    const [kcal, setKcal] = useState(str(food?.per100G.kcal));
    const [protein, setProtein] = useState(str(food?.per100G.proteinG));
    const [carbs, setCarbs] = useState(str(food?.per100G.carbsG));
    const [fat, setFat] = useState(str(food?.per100G.fatG));
    const [fibre, setFibre] = useState(str(food?.per100G.fibreG));
    const [servings, setServings] = useState(food?.servings.map(s => ({ name: s.name, grams: String(s.grams) })) ?? []);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    async function remove() {
        if (!onDelete || saving) return;
        if (!confirmDelete) { setConfirmDelete(true); return; }
        setSaving(true);
        try {
            await onDelete();
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't delete the food, try again.");
            setSaving(false);
        }
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        if (!name.trim()) { setError("Give the food a name."); return; }
        const values = [kcal, protein, carbs, fat].map(parseAmount);
        if (values.some(v => v === null || Number.isNaN(v))) { setError("Fill in calories, protein, carbs and fat per 100 g."); return; }
        const [k, p, c, f] = values as number[];
        const fb = parseAmount(fibre);
        if (Number.isNaN(fb)) { setError("Fibre must be a number, or left empty."); return; }
        if (k > 900 || p + c + f > 105) { setError("Per 100 g a food has at most 900 kcal and 100 g of protein, carbs and fat together."); return; }
        const parsed = servings.filter(s => s.name.trim() || s.grams.trim()).map(s => ({ name: s.name.trim(), grams: parseAmount(s.grams) }));
        if (parsed.some(s => !s.name || s.grams === null || Number.isNaN(s.grams) || s.grams <= 0)) {
            setError("Each serving size needs a name and its weight in grams.");
            return;
        }

        setError(null);
        setSaving(true);
        try {
            await onSave({
                name: name.trim(),
                brand: brand.trim() || null,
                per100G: { kcal: k, proteinG: p, carbsG: c, fatG: f, fibreG: fb },
                servings: parsed.map(s => ({ name: s.name, grams: s.grams as number })),
            });
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save the food, try again.");
            setSaving(false);
        }
    }

    return (
        <form className="food-form" onSubmit={submit} noValidate>
            <div className="tool-field-row">
                <label className="tool-field">
                    <span>Name</span>
                    <input type="text" value={name} maxLength={120} onChange={e => setName(e.target.value)} autoFocus />
                </label>
                <label className="tool-field">
                    <span>Brand<em>optional</em></span>
                    <input type="text" value={brand} maxLength={80} onChange={e => setBrand(e.target.value)} />
                </label>
            </div>

            <fieldset className="food-fieldset">
                <legend>Per 100 g</legend>
                <div className="food-macro-fields">
                    <NumberField label="Calories" unit="kcal" value={kcal} onChange={setKcal} />
                    <NumberField label="Protein" unit="g" value={protein} onChange={setProtein} />
                    <NumberField label="Carbs" unit="g" value={carbs} onChange={setCarbs} />
                    <NumberField label="Fat" unit="g" value={fat} onChange={setFat} />
                    <NumberField label="Fibre" note="optional" unit="g" value={fibre} onChange={setFibre} placeholder="—" />
                </div>
            </fieldset>

            <fieldset className="food-fieldset">
                <legend>Serving sizes<em>optional</em></legend>
                {servings.map((s, i) => (
                    <div key={i} className="food-serving-row">
                        <label className="tool-field">
                            <span className="sr-only">Serving name</span>
                            <input type="text" value={s.name} maxLength={40} placeholder="slice"
                                onChange={e => setServings(list => list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                        </label>
                        <label className="tool-field">
                            <span className="sr-only">Grams per serving</span>
                            <span className="tool-input-unit">
                                <input type="text" inputMode="decimal" value={s.grams} placeholder="30"
                                    onChange={e => setServings(list => list.map((x, j) => (j === i ? { ...x, grams: e.target.value } : x)))} />
                                <span aria-hidden>g</span>
                            </span>
                        </label>
                        <button type="button" className="food-icon-btn" aria-label={`Remove serving ${s.name || i + 1}`}
                            onClick={() => setServings(list => list.filter((_, j) => j !== i))}>
                            <X size={15} />
                        </button>
                    </div>
                ))}
                {servings.length < 10 && (
                    <button type="button" className="food-text-btn" onClick={() => setServings(list => [...list, { name: "", grams: "" }])}>
                        <Plus size={14} aria-hidden /> Add a serving size
                    </button>
                )}
            </fieldset>

            {error && <p className="food-error" role="alert">{error}</p>}
            {confirmDelete && <p className="tool-hint" role="status">Entries you already logged keep their numbers. Tap again to delete.</p>}
            <div className="food-actions">
                {onDelete && (
                    <button type="button" className="food-text-btn food-danger" onClick={remove} disabled={saving}>
                        {confirmDelete ? "Delete for good" : "Delete food"}
                    </button>
                )}
                <button type="button" className="food-text-btn" onClick={onCancel}>Cancel</button>
                <button type="submit" className="button-component green food-primary" disabled={saving}>
                    {saving ? "Saving…" : food ? "Save food" : "Add food"}
                </button>
            </div>
        </form>
    );
}

export default FoodForm;
