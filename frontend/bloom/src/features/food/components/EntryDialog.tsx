import { useEffect, useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import { Clock } from "lucide-react";
import type { FoodDayData, FoodEntryData, NutrientsData, NutritionTargetsData, ServingSizeData } from "../types.ts";
import { deleteFoodEntry, getFoods, updateFoodEntry } from "../api.ts";
import { describeAmount, fill, formatKcal, gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "../foodMath.ts";
import { atTime } from "../timeline.ts";
import AmountFields from "./AmountFields.tsx";
import NumberField from "./NumberField.tsx";

interface EntryDialogProps {
    date: string;
    entry: FoodEntryData;
    /** The day's targets: how much of each this food is. */
    targets: NutritionTargetsData | null;
    onClose: () => void;
    onChanged: (day: FoodDayData) => void;
}

const str = (n: number | null | undefined) => (n == null ? "" : String(n));

const clock = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** A logged food: what it holds and how much of the day's targets that is; change how much or when, or remove it. */
function EntryDialog({ date, entry, targets, onClose, onChanged }: EntryDialogProps) {
    const [time, setTime] = useState(clock(entry.loggedAt));
    const quick = entry.foodId == null;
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
    const quickValues = [kcal, protein, carbs, fat].map(v => parseAmount(v) ?? 0);
    const shown: NutrientsData = quick
        ? quickValues.some(Number.isNaN) ? entry.nutrients
            : { kcal: quickValues[0], proteinG: quickValues[1], carbsG: quickValues[2], fatG: quickValues[3], fibreG: entry.nutrients.fibreG }
        : preview ?? entry.nutrients;

    async function save(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        let body;
        if (quick) {
            const k = parseAmount(kcal);
            const macros = [protein, carbs, fat].map(v => parseAmount(v) ?? 0);
            if (k === null || Number.isNaN(k) || macros.some(Number.isNaN)) { setError("Enter the calories, and numbers for the macros."); return; }
            body = { name: name.trim() || null, nutrients: { kcal: k, proteinG: macros[0], carbsG: macros[1], fatG: macros[2], fibreG: entry.nutrients.fibreG ?? null } };
        } else {
            if (grams === null || grams > 10_000) { setError("Enter how much you had."); return; }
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

    return (
        <Overlay title={entry.name} subtitle={entry.brand ?? describeAmount(entry)} onClose={onClose} panelClassName="food-dialog">
            <FoodFacts n={shown} />
            {targets && <TargetImpact n={shown} targets={targets} />}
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
                    </>
                )}
                <label className="tool-field food-time-field">
                    <span>Eaten at</span>
                    <span className="food-time-input"><Clock size={14} aria-hidden /><input type="time" value={time} onChange={e => setTime(e.target.value)} /></span>
                </label>
                {error && <p className="food-error" role="alert">{error}</p>}
                <div className="food-actions food-actions-split">
                    <button type="button" className="food-text-btn food-danger" onClick={remove} disabled={busy}>Remove</button>
                    <button type="submit" className="button-component green food-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                </div>
            </form>
        </Overlay>
    );
}

const MACROS = [
    { key: "proteinG", label: "Protein", cls: "protein", kcalPerG: 4 },
    { key: "carbsG", label: "Carbs", cls: "carbs", kcalPerG: 4 },
    { key: "fatG", label: "Fat", cls: "fat", kcalPerG: 9 },
] as const;

const grams1 = (g: number) => (Math.round(g * 10) / 10).toLocaleString("en-GB");

/** Calories big, then each macro with the share of the calories it brings. */
function FoodFacts({ n }: { n: NutrientsData }) {
    const macroKcal = MACROS.reduce((sum, m) => sum + n[m.key] * m.kcalPerG, 0);
    return (
        <dl className="food-facts" aria-live="polite">
            <div className="food-facts-kcal"><dt>Calories</dt><dd>{formatKcal(n.kcal)}</dd></div>
            {MACROS.map(m => (
                <div key={m.key} className={`food-facts-macro ${m.cls}`}>
                    <dt>{m.label}</dt>
                    <dd>
                        <span className="food-facts-share">{macroKcal > 0 ? Math.round((n[m.key] * m.kcalPerG / macroKcal) * 100) : 0}%</span>
                        <span className="food-facts-amount"><b>{grams1(n[m.key])}</b> g</span>
                    </dd>
                </div>
            ))}
        </dl>
    );
}

const RING_R = 16;
const RING_C = 2 * Math.PI * RING_R;

/** How much of each of the day's targets this food is: a ring per target. */
function TargetImpact({ n, targets }: { n: NutrientsData; targets: NutritionTargetsData }) {
    const rows = [{ key: "kcal", label: "Calories", cls: "kcal" } as const, ...MACROS];
    return (
        <section className="food-impact" aria-labelledby="food-impact-heading">
            <h3 id="food-impact-heading" className="food-pick-heading">Of the day's targets</h3>
            <ul>
                {rows.map(r => {
                    const share = targets[r.key] > 0 ? n[r.key] / targets[r.key] : 0;
                    return (
                        <li key={r.key} className={`food-impact-item ${r.cls}`}>
                            <svg viewBox="0 0 40 40" aria-hidden>
                                <circle className="food-impact-track" cx="20" cy="20" r={RING_R} />
                                {share > 0 && <circle className="food-impact-fill" cx="20" cy="20" r={RING_R}
                                    strokeDasharray={`${RING_C * fill(n[r.key], targets[r.key])} ${RING_C}`} transform="rotate(-90 20 20)" />}
                            </svg>
                            <b>{Math.round(share * 100)}%</b>
                            <span>{r.label}</span>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

export default EntryDialog;
