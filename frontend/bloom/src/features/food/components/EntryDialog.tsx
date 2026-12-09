import { useEffect, useState, type FormEvent } from "react";
import { Copy, Trash2 } from "lucide-react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { FoodDayData, FoodEntryData, NutrientsData, NutritionTargetsData, ServingSizeData } from "../types.ts";
import { deleteFoodEntry, getFoods, updateFoodEntry } from "../api.ts";
import { copyFoodEntries } from "../outbox.ts";
import { addNutrients, gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "../foodMath.ts";
import { FoodName } from "./Macro.tsx";
import { atTime } from "../timeline.ts";
import AmountFields from "./AmountFields.tsx";
import NumberField from "./NumberField.tsx";
import { CarbBreakdown, FoodFacts, TargetImpact } from "./FoodFacts.tsx";

interface EntryDialogProps {
    date: string;
    entry: FoodEntryData;
    /** The day's targets: how much of each this food is. */
    targets: NutritionTargetsData | null;
    /** What the day adds up to, this entry included. */
    dayTotals: NutrientsData;
    onClose: () => void;
    onChanged: (day: FoodDayData) => void;
    /** After "Duplicate": `synced` when the server has the copy, `queued` when it waits on the device. */
    onCopied: (status: "synced" | "queued") => void;
}

const str = (n: number | null | undefined) => (n == null ? "" : String(n));

const clock = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** A logged food: what it holds and how much of the day's targets that is; change how much or when, or remove it. */
function EntryDialog({ date, entry, targets, dayTotals, onClose, onChanged, onCopied }: EntryDialogProps) {
    const [time, setTime] = useState(clock(entry.loggedAt));
    const quick = entry.foodId == null;
    const [error, setError] = useState<string | null>(null);
    const [tried, setTried] = useState(false);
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
    const quickValues = [kcal, protein, carbs, fat].map(v => parseAmount(v) ?? 0);
    const k = parseAmount(kcal);
    const kcalError = tried && quick && (k === null || Number.isNaN(k)) ? "Enter the calories." : null;
    const macroError = (v: string) => (tried && Number.isNaN(parseAmount(v) ?? 0) ? "Enter a number." : null);
    const amountError = tried && !quick && (grams === null || grams > 10_000) ? "Enter how much you had." : null;
    const shown: NutrientsData = quick
        ? quickValues.some(Number.isNaN) ? entry.nutrients
            : { kcal: quickValues[0], proteinG: quickValues[1], carbsG: quickValues[2], fatG: quickValues[3], fibreG: entry.nutrients.fibreG }
        : preview ?? entry.nutrients;

    async function save(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        let body;
        if (quick) {
            const macros = [protein, carbs, fat].map(v => parseAmount(v) ?? 0);
            if (k === null || Number.isNaN(k) || macros.some(Number.isNaN)) { setTried(true); return; }
            body = { name: name.trim() || null, nutrients: { kcal: k, proteinG: macros[0], carbsG: macros[1], fatG: macros[2], fibreG: entry.nutrients.fibreG ?? null } };
        } else {
            if (grams === null || grams > 10_000) { setTried(true); return; }
            body = unit.kind === "serving"
                ? { grams, servingName: unit.serving.name, servingCount: q }
                : { grams, servingName: null, servingCount: null };
        }
        const [h, m] = time.split(":").map(Number);
        const moved = time !== clock(entry.loggedAt) && Number.isFinite(h) && Number.isFinite(m);
        setError(null);
        setBusy(true);
        try {
            onChanged((await updateFoodEntry(date, entry.id, { ...body, loggedAt: moved ? atTime(date, h, m).toISOString() : null })).day);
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

    async function duplicate() {
        if (busy) return;
        setBusy(true);
        try {
            onCopied((await copyFoodEntries(date, date, [entry], false)).status);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't duplicate it, try again.");
            setBusy(false);
        }
    }

    // The rest of the day: what "Day" adds this entry (as edited) to.
    const n = entry.nutrients;
    const rest = addNutrients(dayTotals, { kcal: -n.kcal, proteinG: -n.proteinG, carbsG: -n.carbsG, fatG: -n.fatG, fibreG: null });

    const timeField = (
        <label className="tool-field food-time-field">
            <span>Eaten at</span>
            <input type="time" value={time} onChange={e => setTime(e.target.value)} />
        </label>
    );

    return (
        <Overlay title={entry.name} onClose={onClose} panelClassName="food-dialog food-entry-dialog">
            {/* MacroFactor's header: the close button on the left, the name centred beside it. The amount is in the bar below. */}
            <div className="food-step-title">
                <p className="food-step-name"><FoodName name={entry.name} brand={entry.brand} /></p>
            </div>
            <form className="food-form food-sheet-form" onSubmit={save} noValidate>
                <FoodFacts n={shown} />
                {/* MacroFactor's round actions under the numbers. */}
                <div className="food-entry-actions">
                    <button type="button" className="food-round-action food-danger" onClick={remove} disabled={busy}>
                        <span aria-hidden><Trash2 size={18} /></span>Remove
                    </button>
                    <button type="button" className="food-round-action" onClick={duplicate} disabled={busy}>
                        <span aria-hidden><Copy size={18} /></span>Duplicate
                    </button>
                </div>
                <TargetImpact n={shown} day={rest} targets={targets} />
                {!quick && <CarbBreakdown n={shown} targets={targets} />}
                {quick && (
                    <>
                        <NumberField big label="Calories" unit="kcal" value={kcal} onChange={setKcal} error={kcalError} />
                        <div className="food-macro-fields">
                            <NumberField label="Protein" unit="g" value={protein} onChange={setProtein} error={macroError(protein)} />
                            <NumberField label="Fat" unit="g" value={fat} onChange={setFat} error={macroError(fat)} />
                            <NumberField label="Carbs" unit="g" value={carbs} onChange={setCarbs} error={macroError(carbs)} />
                        </div>
                        <label className="tool-field">
                            <span>Name</span>
                            <input type="text" value={name} maxLength={120} onChange={e => setName(e.target.value)} />
                        </label>
                    </>
                )}
                {/* MacroFactor's bottom bar: how much and when, then remove or save. */}
                <div className="food-sheet-foot food-amount-foot">
                    {error && <p className="food-error" role="alert">{error}</p>}
                    <div className="food-entry-fields">
                        {!quick && (
                            <AmountFields quantity={quantity} onQuantity={setQuantity} unit={unit} servings={servings} error={amountError} autoFocus={false}
                                onUnit={u => {
                                    setUnit(u);
                                    setQuantity(u.kind === "grams" ? str(grams ?? entry.grams) : "1");
                                }} />
                        )}
                        {timeField}
                    </div>
                    <div className="food-foot-buttons">
                        <button type="submit" className="button-component green food-primary food-foot-wide" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                    </div>
                </div>
            </form>
        </Overlay>
    );
}

export default EntryDialog;
