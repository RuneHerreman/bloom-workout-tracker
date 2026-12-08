import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { EditedTargetsBody, NutritionGoalData, NutritionTargetsData } from "../types.ts";
import { setTargets } from "../api.ts";
import { getBody } from "../../body/api.ts";
import { formatKcal, parseAmount, suggestTargets } from "../foodMath.ts";
import NumberField from "./NumberField.tsx";

interface TargetsDialogProps {
    /** What the fields start with. */
    targets: EditedTargetsBody | null;
    /** The client's date: targets saved here apply from this day on. */
    from: string;
    onClose: () => void;
    onSaved: (targets: NutritionTargetsData) => void;
    title?: string;
    saveLabel?: string;
    /** Saves the values some other way (accepting an edited check-in); the default sets your targets. */
    save?: (targets: EditedTargetsBody) => Promise<NutritionTargetsData>;
    /**
     * Offer numbers to start from (#122): the expenditure estimate (null when it's off or unknown) and the weekly
     * goal, with the macro calculator's split for the latest weigh-in.
     */
    suggest?: { expenditureKcal: number | null; goal: NutritionGoalData | null };
}

/** The daily calories and macros to aim for, typed in (the macro calculator can work them out). */
function TargetsDialog({ targets, from, onClose, onSaved, title = "Daily targets", saveLabel = "Save targets", save, suggest }: TargetsDialogProps) {
    const [kcal, setKcal] = useState(targets ? String(targets.kcal) : "");
    const [protein, setProtein] = useState(targets ? String(targets.proteinG) : "");
    const [carbs, setCarbs] = useState(targets ? String(targets.carbsG) : "");
    const [fat, setFat] = useState(targets ? String(targets.fatG) : "");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const weightKg = useLatestWeight(!!suggest);

    // With calories typed, fill the macros for them; with none, start from the expenditure estimate.
    const typedKcal = parseAmount(kcal);
    const startKcal = typedKcal != null && typedKcal >= 500 && typedKcal <= 10_000 ? typedKcal
        : kcal.trim() === "" ? suggest?.expenditureKcal ?? null : null;
    const suggested = suggest && weightKg && startKcal
        ? suggestTargets({ kcal: startKcal, weightKg, goal: suggest.goal?.goal, proteinPerKg: suggest.goal?.proteinPerKg })
        : null;
    // Nothing to offer once the fields already hold it.
    const filled = suggested && [protein, carbs, fat].map(parseAmount).join() === [suggested.proteinG, suggested.carbsG, suggested.fatG].join();
    const suggestion = filled ? null : suggested;

    function useSuggestion() {
        if (!suggestion) return;
        if (kcal.trim() === "") setKcal(String(suggestion.kcal));
        setProtein(String(suggestion.proteinG));
        setCarbs(String(suggestion.carbsG));
        setFat(String(suggestion.fatG));
        setError(null);
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        const values = [kcal, protein, carbs, fat].map(parseAmount);
        if (values.some(v => v === null || Number.isNaN(v))) { setError("Fill in all four."); return; }
        const [k, p, c, f] = (values as number[]).map(Math.round);
        if (k < 500 || k > 10_000) { setError("Calories must be between 500 and 10,000."); return; }
        if ([p, c, f].some(g => g > 1500)) { setError("A macro target is at most 1,500 g."); return; }
        setError(null);
        setSaving(true);
        const body = { kcal: k, proteinG: p, carbsG: c, fatG: f };
        try {
            onSaved(await (save ? save(body) : setTargets({ ...body, from })));
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save, try again.");
            setSaving(false);
        }
    }

    return (
        <Overlay title={title} onClose={onClose} panelClassName="food-dialog">
            <form className="food-form" onSubmit={submit} noValidate>
                <div className="food-macro-fields">
                    <NumberField label="Calories" unit="kcal" value={kcal} onChange={setKcal} />
                    <NumberField label="Protein" unit="g" value={protein} onChange={setProtein} />
                    <NumberField label="Carbs" unit="g" value={carbs} onChange={setCarbs} />
                    <NumberField label="Fat" unit="g" value={fat} onChange={setFat} />
                </div>
                {suggestion && (
                    <button type="button" className="food-text-btn food-action-btn food-suggest-btn" onClick={useSuggestion}>
                        {kcal.trim() === "" ? `Start from your expenditure (~${formatKcal(suggestion.kcal)} kcal)` : "Fill in macros for these calories"}
                    </button>
                )}
                <p className="tool-hint">
                    {save
                        ? "These apply from today; earlier days keep their targets."
                        : <>Not sure? The <Link to="/tools/macro-calculator">macro calculator</Link> works them out from your weight trend and goal.</>}
                </p>
                {error && <p className="food-error" role="alert">{error}</p>}
                <div className="food-actions">
                    <button type="button" className="food-text-btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="button-component green food-primary" disabled={saving}>{saving ? "Saving…" : saveLabel}</button>
                </div>
            </form>
        </Overlay>
    );
}

/** The latest weigh-in, for the macro split; null until loaded or when there is none. */
function useLatestWeight(enabled: boolean): number | null {
    const [kg, setKg] = useState<number | null>(null);
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        getBody()
            .then(entries => {
                const latest = entries.reduce<(typeof entries)[number] | null>((a, e) => (!a || e.date > a.date ? e : a), null);
                if (live) setKg(latest?.weightKg ?? null);
            })
            .catch(() => {});
        return () => { live = false; };
    }, [enabled]);
    return kg;
}

export default TargetsDialog;
