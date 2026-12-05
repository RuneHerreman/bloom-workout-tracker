import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ChevronLeft, Pencil, Plus, Search } from "lucide-react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { FoodData, MealName } from "../../../assets/js/data/apiTypes.ts";
import { createFood, deleteFood, getFoods, updateFood } from "../api.ts";
import { saveFoodEntry } from "../outbox.ts";
import { formatKcal, gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "../foodMath.ts";
import AmountFields from "./AmountFields.tsx";
import FoodForm from "./FoodForm.tsx";
import MealPicker from "./MealPicker.tsx";
import NumberField from "./NumberField.tsx";
import NutrientLine from "./NutrientLine.tsx";

interface AddFoodDialogProps {
    date: string;
    meal: MealName;
    /** Open on quick add instead of the food list. */
    startWithQuickAdd?: boolean;
    onClose: () => void;
    /** After a save: `synced` when the server has it, `queued` when it waits on the device. */
    onLogged: (status: "synced" | "queued") => void;
}

type Step = { kind: "pick" } | { kind: "new" } | { kind: "amount"; food: FoodData } | { kind: "edit"; food: FoodData };

const matches = (f: FoodData, q: string) =>
    f.name.toLowerCase().includes(q) || (f.brand?.toLowerCase().includes(q) ?? false);

/** Pick one of your foods (or make one) and say how much, or quick add the totals. */
function AddFoodDialog({ date, meal: initialMeal, startWithQuickAdd = false, onClose, onLogged }: AddFoodDialogProps) {
    const [tab, setTab] = useState<"foods" | "quick">(startWithQuickAdd ? "quick" : "foods");
    const [step, setStep] = useState<Step>({ kind: "pick" });
    const [meal, setMeal] = useState(initialMeal);
    const [foods, setFoods] = useState<FoodData[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [query, setQuery] = useState("");

    useEffect(() => {
        getFoods().then(setFoods).catch(e => { setFoods([]); setLoadError((e as { error?: string })?.error ?? "Couldn't load your foods."); });
    }, []);

    const q = query.trim().toLowerCase();
    const shown = useMemo(() => (foods ?? []).filter(f => !q || matches(f, q)), [foods, q]);

    const title = step.kind === "new" ? "New food" : step.kind === "edit" ? `Edit ${step.food.name}` : step.kind === "amount" ? step.food.name : `Add to ${initialMeal.toLowerCase()}`;
    const subtitle = step.kind === "amount" && step.food.brand ? step.food.brand : undefined;

    return (
        <Overlay title={title} subtitle={subtitle} onClose={onClose} panelClassName="food-dialog">
            {step.kind === "pick" && (
                <div className="segmented food-tabs" role="tablist" aria-label="How to add">
                    <button type="button" role="tab" aria-selected={tab === "foods"} className={`segmented-item${tab === "foods" ? " active" : ""}`} onClick={() => setTab("foods")}>Your foods</button>
                    <button type="button" role="tab" aria-selected={tab === "quick"} className={`segmented-item${tab === "quick" ? " active" : ""}`} onClick={() => setTab("quick")}>Quick add</button>
                </div>
            )}

            {step.kind === "pick" && tab === "foods" && (
                <div className="food-pick">
                    <label className="food-search">
                        <Search size={15} aria-hidden />
                        <span className="sr-only">Search your foods</span>
                        <input type="search" value={query} placeholder="Search your foods" autoFocus onChange={e => setQuery(e.target.value)} />
                    </label>
                    {loadError && <p className="food-error" role="alert">{loadError}</p>}
                    {foods === null ? (
                        <p className="tool-hint">Loading your foods…</p>
                    ) : shown.length === 0 ? (
                        <p className="tool-hint food-pick-empty">
                            {foods.length === 0 ? "You have no foods yet. Add the first one with its label values." : `No food matches “${query.trim()}”.`}
                        </p>
                    ) : (
                        <ul className="food-pick-list">
                            {shown.map(f => (
                                <li key={f.id}>
                                    <button type="button" className="food-pick-item" onClick={() => setStep({ kind: "amount", food: f })}>
                                        <span className="food-pick-name">{f.name}{f.brand && <span className="food-muted"> · {f.brand}</span>}</span>
                                        <span className="food-muted">{formatKcal(f.per100G.kcal)} kcal / 100 g</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <button type="button" className="food-text-btn food-new-btn" onClick={() => setStep({ kind: "new" })}>
                        <Plus size={14} aria-hidden /> New food{q && foods?.every(f => f.name.toLowerCase() !== q) ? ` “${query.trim()}”` : ""}
                    </button>
                </div>
            )}

            {step.kind === "pick" && tab === "quick" && (
                <QuickAddForm date={date} meal={meal} onMeal={setMeal} onLogged={onLogged} onCancel={onClose} />
            )}

            {step.kind === "new" && (
                <FoodForm
                    initialName={query.trim()}
                    onCancel={() => setStep({ kind: "pick" })}
                    onSave={async body => {
                        const food = await createFood(body);
                        setFoods(list => [...(list ?? []), food]);
                        setStep({ kind: "amount", food });
                    }}
                />
            )}

            {step.kind === "edit" && (
                <FoodForm
                    food={step.food}
                    onCancel={() => setStep({ kind: "amount", food: step.food })}
                    onSave={async body => {
                        const food = await updateFood(step.food.id, body);
                        setFoods(list => (list ?? []).map(f => (f.id === food.id ? food : f)));
                        setStep({ kind: "amount", food });
                    }}
                    onDelete={async () => {
                        await deleteFood(step.food.id);
                        setFoods(list => (list ?? []).filter(f => f.id !== step.food.id));
                        setStep({ kind: "pick" });
                    }}
                />
            )}

            {step.kind === "amount" && (
                <AmountForm food={step.food} date={date} meal={meal} onMeal={setMeal} onLogged={onLogged}
                    onBack={() => setStep({ kind: "pick" })} onEdit={() => setStep({ kind: "edit", food: step.food })} />
            )}
        </Overlay>
    );
}

interface AmountFormProps {
    food: FoodData;
    date: string;
    meal: MealName;
    onMeal: (meal: MealName) => void;
    onLogged: (status: "synced" | "queued") => void;
    onBack: () => void;
    onEdit: () => void;
}

function AmountForm({ food, date, meal, onMeal, onLogged, onBack, onEdit }: AmountFormProps) {
    const first = food.servings[0];
    const [unit, setUnit] = useState<AmountUnit>(first ? { kind: "serving", serving: first } : { kind: "grams" });
    const [quantity, setQuantity] = useState(first ? "1" : "100");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const q = parseAmount(quantity);
    const grams = q !== null && !Number.isNaN(q) && q > 0 ? gramsFor(q, unit) : null;
    const preview = grams !== null ? nutrientsFor(food.per100G, grams) : null;

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        if (grams === null || grams > 10_000) { setError("Enter how much you had."); return; }
        const serving = unit.kind === "serving" ? { servingName: unit.serving.name, servingCount: q } : { servingName: null, servingCount: null };
        setError(null);
        setSaving(true);
        try {
            const result = await saveFoodEntry(date, { meal, foodId: food.id, grams, ...serving }, {
                meal, name: food.name, brand: food.brand, foodId: food.id, grams, ...serving,
                nutrients: preview!, per100G: food.per100G,
            });
            onLogged(result.status);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save, try again.");
            setSaving(false);
        }
    }

    return (
        <form className="food-form" onSubmit={submit} noValidate>
            <AmountFields quantity={quantity} onQuantity={setQuantity} unit={unit} onUnit={u => {
                setUnit(u);
                setQuantity(u.kind === "grams" ? String(grams ?? 100) : "1");
            }} servings={food.servings} />
            <MealPicker value={meal} onChange={onMeal} />
            <p className="food-preview" aria-live="polite">
                {preview ? <NutrientLine n={preview} /> : <span className="food-muted">Enter an amount to see what it adds.</span>}
            </p>
            {error && <p className="food-error" role="alert">{error}</p>}
            <div className="food-actions">
                <button type="button" className="food-text-btn" onClick={onBack}><ChevronLeft size={14} aria-hidden /> Back</button>
                <button type="button" className="food-text-btn" onClick={onEdit}><Pencil size={14} aria-hidden /> Edit food</button>
                <button type="submit" className="button-component green food-primary" disabled={saving}>{saving ? "Saving…" : "Log it"}</button>
            </div>
        </form>
    );
}

interface QuickAddFormProps {
    date: string;
    meal: MealName;
    onMeal: (meal: MealName) => void;
    onLogged: (status: "synced" | "queued") => void;
    onCancel: () => void;
}

function QuickAddForm({ date, meal, onMeal, onLogged, onCancel }: QuickAddFormProps) {
    const [name, setName] = useState("");
    const [kcal, setKcal] = useState("");
    const [protein, setProtein] = useState("");
    const [carbs, setCarbs] = useState("");
    const [fat, setFat] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        const k = parseAmount(kcal);
        const macros = [protein, carbs, fat].map(v => parseAmount(v) ?? 0);
        if (k === null || Number.isNaN(k)) { setError("Enter the calories."); return; }
        if (macros.some(Number.isNaN)) { setError("Macros must be numbers, or left empty."); return; }
        const nutrients = { kcal: k, proteinG: macros[0], carbsG: macros[1], fatG: macros[2], fibreG: null };
        setError(null);
        setSaving(true);
        try {
            const result = await saveFoodEntry(date, { meal, name: name.trim() || null, nutrients }, {
                meal, name: name.trim() || "Quick add", brand: null, foodId: null, grams: null,
                servingName: null, servingCount: null, nutrients, per100G: null,
            });
            onLogged(result.status);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save, try again.");
            setSaving(false);
        }
    }

    return (
        <form className="food-form" onSubmit={submit} noValidate>
            <label className="tool-field">
                <span>What<em>optional</em></span>
                <input type="text" value={name} maxLength={120} placeholder="Restaurant dinner" onChange={e => setName(e.target.value)} />
            </label>
            <div className="food-macro-fields">
                <NumberField label="Calories" unit="kcal" value={kcal} onChange={setKcal} />
                <NumberField label="Protein" note="optional" unit="g" value={protein} onChange={setProtein} />
                <NumberField label="Carbs" note="optional" unit="g" value={carbs} onChange={setCarbs} />
                <NumberField label="Fat" note="optional" unit="g" value={fat} onChange={setFat} />
            </div>
            <MealPicker value={meal} onChange={onMeal} />
            {error && <p className="food-error" role="alert">{error}</p>}
            <div className="food-actions">
                <button type="button" className="food-text-btn" onClick={onCancel}>Cancel</button>
                <button type="submit" className="button-component green food-primary" disabled={saving}>{saving ? "Saving…" : "Log it"}</button>
            </div>
        </form>
    );
}

export default AddFoodDialog;
