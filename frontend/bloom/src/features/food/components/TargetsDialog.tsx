import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Check } from "../../../components/icons/index.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { EditedTargetsBody, NutritionGoalData, NutritionTargetsData } from "../types.ts";
import { setTargets } from "../api.ts";
import { getBody } from "../../body/api.ts";
import { getMe } from "../../auth/api.ts";
import { ageInYears, bmrMifflin } from "../../../utils/bodyMath.ts";
import { GOAL_LABEL, formatKcal, parseAmount, suggestTargets } from "../foodMath.ts";
import NumberField from "./NumberField.tsx";
import { MACROS } from "./Macro.tsx";
import {t} from "../../../i18n/index.ts";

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
    /** Opens the goal dialog; left out when the weekly check-in is off. */
    onGoal?: () => void;
}

/** The daily calories and macros to aim for, typed in (the macro calculator can work them out). */
function TargetsDialog({ targets, from, onClose, onSaved, title = t("Daily targets"), saveLabel = t("Save targets"), save, suggest, onGoal }: TargetsDialogProps) {
    const [kcal, setKcal] = useState(targets ? String(targets.kcal) : "");
    const [protein, setProtein] = useState(targets ? String(targets.proteinG) : "");
    const [carbs, setCarbs] = useState(targets ? String(targets.carbsG) : "");
    const [fat, setFat] = useState(targets ? String(targets.fatG) : "");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const body = useBodyBasis(!!suggest);
    const goal = suggest?.goal ?? null;

    // Bloom's own numbers: the expenditure estimate moved by your goal, like the weekly check-in.
    const bloom = suggest?.expenditureKcal && body
        ? suggestTargets({ kcal: suggest.expenditureKcal, weightKg: body.weightKg, goal, bmrKcal: body.bmrKcal, fromExpenditure: true })
        : null;
    const values = [kcal, protein, carbs, fat].map(parseAmount);
    const inUse = !!bloom && values.join() === [bloom.kcal, bloom.proteinG, bloom.carbsG, bloom.fatG].join();
    // Calories of your own typed in: offer the macros for them.
    const typedKcal = values[0];
    const forTyped = suggest && body && !inUse && typedKcal != null && typedKcal >= 500 && typedKcal <= 10_000 && typedKcal !== bloom?.kcal
        ? suggestTargets({ kcal: typedKcal, weightKg: body.weightKg, goal })
        : null;
    const macrosMatch = forTyped && values.slice(1).join() === [forTyped.proteinG, forTyped.carbsG, forTyped.fatG].join();

    function fill(entry: { kcal: number; proteinG: number; carbsG: number; fatG: number }) {
        setKcal(String(entry.kcal));
        setProtein(String(entry.proteinG));
        setCarbs(String(entry.carbsG));
        setFat(String(entry.fatG));
        setError(null);
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        const values = [kcal, protein, carbs, fat].map(parseAmount);
        if (values.some(v => v === null || Number.isNaN(v))) { setError(t("Fill in all four.")); return; }
        const [k, p, c, f] = (values as number[]).map(Math.round);
        if (k < 500 || k > 10_000) { setError(t("Calories must be between 500 and 10,000.")); return; }
        if ([p, c, f].some(g => g > 1500)) { setError(t("A macro target is at most 1,500 g.")); return; }
        setError(null);
        setSaving(true);
        const body = { kcal: k, proteinG: p, carbsG: c, fatG: f };
        try {
            onSaved(await (save ? save(body) : setTargets({ ...body, from })));
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
            setSaving(false);
        }
    }

    return (
        <Overlay title={title} onClose={onClose} panelClassName="food-dialog">
            <form className="food-form" onSubmit={submit} noValidate>
                {bloom && suggest?.expenditureKcal && (
                    <section className="food-targets-suggest" aria-labelledby="food-targets-suggest-title">
                        <div className="food-targets-suggest-head">
                            <h3 id="food-targets-suggest-title">{t("Bloom suggests")}</h3>
                            {onGoal && (
                                <button type="button" className="food-text-btn food-action-btn" onClick={onGoal}>{goal ? t("Change goal") : t("Set a goal")}</button>
                            )}
                        </div>
                        <p className="food-targets-suggest-kcal"><b>{formatKcal(bloom.kcal)}</b>{" "}{t("kcal a day")}</p>
                        <dl className="food-targets-suggest-macros">
                            {MACROS.map(m => (
                                <div key={m.key} className={m.cls}>
                                    <dt>{m.label}</dt>
                                    <dd>{bloom[m.key]} g</dd>
                                </div>
                            ))}
                        </dl>
                        <p className="food-targets-suggest-why">{whyText(suggest.expenditureKcal, bloom.deltaKcal, goal)}</p>
                        {bloom.floored && (
                            <p className="food-targets-suggest-note">{t("Your goal would go below a safe minimum, so this is the minimum instead.")}</p>
                        )}
                        {inUse
                            ? <span className="food-targets-in-use"><Check size={16} aria-hidden />{" "}{t("In use")}</span>
                            : <button type="button" className="button-component modern food-targets-use" onClick={() => fill(bloom)}>{t("Use these")}</button>}
                    </section>
                )}
                <div className="food-macro-fields food-targets-fields">
                    <NumberField label={t("Calories")} unit="kcal" value={kcal} onChange={setKcal} />
                    <NumberField label={t("Protein")} unit="g" value={protein} onChange={setProtein} />
                    <NumberField label={t("Fat")} unit="g" value={fat} onChange={setFat} />
                    <NumberField label={t("Carbs")} unit="g" value={carbs} onChange={setCarbs} />
                </div>
                {forTyped && !macrosMatch && (
                    <button type="button" className="food-text-btn food-action-btn food-suggest-btn" onClick={() => fill(forTyped)}>
                        {t("Fill in macros for {value} kcal", { value: formatKcal(typedKcal!) })}
                    </button>
                )}
                {!bloom && <p className="tool-hint">
                    {save
                        ? t("These apply from today; earlier days keep their targets.")
                        : <>{t("Not sure? The")}{" "}<Link to="/tools/macro-calculator">{t("macro calculator")}</Link>{" "}{t("works them out from your weight trend and goal.")}</>}
                </p>}
                {error && <p className="food-error" role="alert">{error}</p>}
                <div className="food-actions">
                    <button type="button" className="food-text-btn" onClick={onClose}>{t("Cancel")}</button>
                    <button type="submit" className="button-component green food-primary" disabled={saving}>{saving ? t("Saving…") : saveLabel}</button>
                </div>
            </form>
        </Overlay>
    );
}

/** The latest weigh-in, for the macro split; null until loaded or when there is none. */
/** Why the suggestion is what it is, in one line. */
function whyText(expenditureKcal: number, deltaKcal: number, goal: NutritionGoalData | null): string {
    const burned = t("~{value} kcal burned", { value: formatKcal(Math.round(expenditureKcal / 10) * 10) });
    if (!goal || goal.goal === "Maintain" || deltaKcal === 0) return t("From {burned}{value}.", { burned, value: goal ? t(", to keep your weight") : ". No goal yet, so this keeps your weight" });
    return t("From {burned}, {value}{value2} for {value3} {ratePct}% a week.", { burned, value: deltaKcal < 0 ? "−" : "+", value2: formatKcal(Math.abs(deltaKcal)), value3: GOAL_LABEL[goal.goal] ?? goal.goal, ratePct: goal.ratePct });
}

/**
 * The weight the suggestion is worked out for, and resting energy for its floor: the latest weigh-in, else the weight
 * in your profile (so it works before the first weigh-in).
 */
function useBodyBasis(enabled: boolean): { weightKg: number; bmrKcal: number | null } | null {
    const [basis, setBasis] = useState<{ weightKg: number; bmrKcal: number | null } | null>(null);
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        Promise.all([getBody().catch(() => []), getMe().catch(() => null)]).then(([entries, me]) => {
            const latest = entries.reduce<(typeof entries)[number] | null>((a, e) => (!a || e.date > a.date ? e : a), null);
            const weightKg = latest?.weightKg ?? (me?.weight && me.weight > 0 ? me.weight : null);
            if (!live || !weightKg) return;
            let bmrKcal: number | null = null;
            if (me?.height && me.birthDate) {
                const [y, m, d] = me.birthDate.split("-").map(Number);
                const entry = new Date();
                const age = ageInYears([y, m, d], [entry.getFullYear(), entry.getMonth() + 1, entry.getDate()]);
                // Without a sex, the lower of the two: the floor then never asks for more than it should.
                bmrKcal = bmrMifflin({ weightKg, heightCm: me.height, age, sex: me.sex === "Male" ? "male" : "female" });
            }
            setBasis({ weightKg, bmrKcal });
        });
        return () => { live = false; };
    }, [enabled]);
    return basis;
}

export default TargetsDialog;
