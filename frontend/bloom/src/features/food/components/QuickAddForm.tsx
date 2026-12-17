import { useState, type FormEvent } from "react";
import Select from "../../../components/ui/Select.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { formatKcal, parseAmount } from "../foodMath.ts";
import NumberField from "./NumberField.tsx";
import { logLabel, plateItem, type PlateItem, type PlateSum } from "./plate.ts";

/** The label lines beyond the macros that quick add takes, by nutrient catalog key. */
const QUICK_EXTRAS = [
    { key: "sugars", label: "Sugars", unit: "g" }, { key: "saturated", label: "Sat. fat", unit: "g" }, { key: "sodium", label: "Sodium", unit: "mg" },
];

interface QuickAddFormProps {
    /** A quick add on the plate to change: its values to start from, and the bar has only Update (through `onAdd`). */
    initial?: PlateItem;
    busy: boolean;
    plate: PlateSum;
    error: string | null;
    onAdd: (item: PlateItem) => void;
    /** Log this (or, with the form left empty, just the plate). */
    onLog: (item: PlateItem | null) => void;
}

/**
 * Calories and macros without a food, MacroFactor's quick add: calories first and big, what the macros add up to right
 * under it, the macros in three columns, a name; "Add to plate" and "Log" at the bottom. Errors sit on their field.
 */
function QuickAddForm({ initial, busy, plate, error: plateError, onAdd, onLog }: QuickAddFormProps) {
    const start = initial?.preview.nutrients;
    const [name, setName] = useState(initial?.body.name ?? "");
    const [kcal, setKcal] = useState(start ? String(start.kcal) : "");
    const [protein, setProtein] = useState(start ? String(start.proteinG) : "");
    const [fat, setFat] = useState(start ? String(start.fatG) : "");
    const [carbs, setCarbs] = useState(start ? String(start.carbsG) : "");
    const [tried, setTried] = useState(false);
    const detailed = usePreferences().preferences.loggingAids.detailedNutrients;
    const [extra, setExtra] = useState<Record<string, string>>(
        () => Object.fromEntries(QUICK_EXTRAS.map(x => [x.key, String(start?.other?.[x.key] ?? "")])));
    // Energy as the label says it: kcal, or kJ (European labels list both), kept in kcal.
    const [unit, setUnit] = useState<"kcal" | "kJ">("kcal");

    const typed = parseAmount(kcal);
    const k = typed === null || Number.isNaN(typed) || unit === "kcal" ? typed : Math.round(typed / 4.184);
    const kcalError = k === null || Number.isNaN(k) ? "Enter the energy." : null;
    const macro = (v: string) => parseAmount(v) ?? 0;
    const macroError = (v: string) => (tried && Number.isNaN(macro(v)) ? "Enter a number." : null);
    const [p, f, c] = [macro(protein), macro(fat), macro(carbs)];
    const extras = QUICK_EXTRAS.map(x => [x.key, parseAmount(extra[x.key] ?? "")] as const);
    const macrosOk = ![p, f, c, ...extras.map(([, v]) => v ?? 0)].some(Number.isNaN);
    const macroKcal = macrosOk ? Math.round(p * 4 + f * 9 + c * 4) : 0;
    const valid = !kcalError && macrosOk;
    const empty = [name, kcal, protein, fat, carbs, ...Object.values(extra)].every(v => !v.trim());

    function build(): PlateItem {
        // What the form doesn't show stays as it was; an emptied field is unknown again.
        const other = { ...start?.other };
        for (const [key, v] of extras) if (v === null) delete other[key]; else other[key] = v;
        const nutrients = { kcal: k ?? 0, proteinG: p, carbsG: c, fatG: f, fibreG: start?.fibreG ?? null, other };
        return plateItem({ name: name.trim() || null, nutrients }, {
            name: name.trim() || "Quick add", brand: null, foodId: null, grams: null,
            servingName: null, servingCount: null, nutrients, per100G: null,
        });
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        if (initial) { if (valid) onAdd(build()); else setTried(true); return; }
        if (valid) onLog(build());
        else if (empty && plate.count > 0) onLog(null);
        else setTried(true);
    }

    return (
        <form className="food-form food-sheet-form food-quick" onSubmit={submit} noValidate>
            <div className="food-energy-row">
                {/* In kJ the field shows what that is in kcal, where the unit would sit. */}
                <NumberField big label="Energy" value={kcal} onChange={setKcal} error={tried ? kcalError : null}
                    unit={unit === "kJ" && k != null && !Number.isNaN(k) && kcal.trim() ? `${formatKcal(k)} kcal` : ""}
                    hint={`Macro sum is ${formatKcal(macroKcal)} kcal`} />
                <span className="food-energy-unit">
                    <Select bare aria-label="Energy unit" value={unit} onChange={v => setUnit(v as "kcal" | "kJ")}
                        options={[{ value: "kcal", label: "kcal" }, { value: "kJ", label: "kJ" }]} />
                </span>
            </div>
            <div className="food-macro-fields">
                <NumberField label="Protein" unit="g" value={protein} onChange={setProtein} error={macroError(protein)} />
                <NumberField label="Fat" unit="g" value={fat} onChange={setFat} error={macroError(fat)} />
                <NumberField label="Carbs" unit="g" value={carbs} onChange={setCarbs} error={macroError(carbs)} />
            </div>
            <label className="tool-field">
                <span>Name</span>
                <input type="text" value={name} maxLength={120} placeholder="Optional, e.g. Restaurant dinner" onChange={e => setName(e.target.value)} />
            </label>
            {detailed && (
                <details className="food-quick-more" open={QUICK_EXTRAS.some(x => start?.other?.[x.key] != null) || undefined}>
                    <summary>More nutrients</summary>
                    <div className="food-macro-fields">
                        {QUICK_EXTRAS.map(x => (
                            <NumberField key={x.key} label={x.label} unit={x.unit} value={extra[x.key] ?? ""} placeholder="—"
                                onChange={v => setExtra(o => ({ ...o, [x.key]: v }))}
                                error={tried && Number.isNaN(parseAmount(extra[x.key] ?? "") ?? 0) ? "Enter a number." : null} />
                        ))}
                    </div>
                </details>
            )}
            <div className="food-sheet-foot">
                {plateError && <p className="food-error" role="alert">{plateError}</p>}
                <div className="food-foot-buttons food-foot-stack">
                    {initial ? (
                        <button type="submit" className="button-component green food-primary">Update</button>
                    ) : (
                        <>
                            <button type="button" className="button-component modern food-primary" disabled={busy}
                                onClick={() => { if (valid) onAdd(build()); else setTried(true); }}>
                                Add to plate
                            </button>
                            <button type="submit" className="button-component green food-primary" disabled={busy}>
                                {busy ? "Logging…" : logLabel(plate.count + (valid ? 1 : 0), plate.kcal + (valid ? k ?? 0 : 0))}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </form>
    );
}

export default QuickAddForm;
