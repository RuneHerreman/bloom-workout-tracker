import { useId, useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { CheckInData, MacroSplit, NutritionGoalData, Weekday, WeightGoal } from "../types.ts";
import { checkInNow, setGoal } from "../api.ts";
import { DEFAULT_RATE, PROTEIN_OPTIONS, RATES, savedMacroGoal } from "../../tool-pages/macros/macroPlan.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { PROTEIN_DEFAULT } from "../../../utils/bodyMath.ts";
import Select from "../../../components/ui/Select.tsx";
import {t} from "../../../i18n/index.ts";
import { weekdayName } from "../../../i18n/index.ts";

const GOALS: { value: WeightGoal; label: string }[] = [
    { value: "Lose", label: t("Lose") },
    { value: "Maintain", label: t("Maintain") },
    { value: "Gain", label: t("Gain") },
];
const SPLITS: { value: MacroSplit; label: string }[] = [
    { value: "Balanced", label: t("Balanced") },
    { value: "LowFat", label: t("Low fat") },
    { value: "LowCarb", label: t("Low carb") },
];
/** % more calories on training days; the server takes up to 20. */
const SHIFTS = [5, 10, 15, 20];
const WEEKDAYS: Weekday[] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const key = (g: WeightGoal) => g.toLowerCase() as "lose" | "maintain" | "gain";
const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** Where the dialog starts: your goal, else what you last picked in the macro calculator. */
function start(goal: NutritionGoalData | null): NutritionGoalData {
    if (goal) return goal;
    const saved = savedMacroGoal();
    const g: WeightGoal = saved ? (saved.goal === "lose" ? "Lose" : saved.goal === "gain" ? "Gain" : "Maintain") : "Maintain";
    return {
        goal: g,
        ratePct: saved?.rate ?? DEFAULT_RATE[key(g)],
        proteinPerKg: saved?.protein ?? PROTEIN_DEFAULT[key(g)],
        split: "Balanced",
        checkInDay: "Monday",
        trainingShiftPct: 0,
    };
}

interface GoalDialogProps {
    goal: NutritionGoalData | null;
    today: string;
    onClose: () => void;
    /** The goal is saved; `checkIn` is this week's suggestion (null when it couldn't be worked out right away). */
    onSaved: (goal: NutritionGoalData, checkIn: CheckInData | null) => void;
}

/**
 * Your weight goal and weekly check-in (#111). Only the goal itself is asked: weight, height, age and sex come from
 * your profile and weigh-ins, as in the macro calculator.
 */
function GoalDialog({ goal, today, onClose, onSaved }: GoalDialogProps) {
    const uid = useId();
    const [value, setValue] = useState<NutritionGoalData>(() => start(goal));
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const splitAvailable = usePreferences().preferences.feedback.trainingDayTargets;
    const shift = value.trainingShiftPct ?? 0;
    const rates = RATES[key(value.goal)];

    function pickGoal(g: WeightGoal) {
        if (g === value.goal) return;
        // A target belongs to its direction: switching drops it (set a new one in the macro calculator).
        setValue(v => ({ ...v, goal: g, ratePct: DEFAULT_RATE[key(g)], proteinPerKg: goal ? v.proteinPerKg : PROTEIN_DEFAULT[key(g)], targetWeightKg: null }));
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        setError(null);
        setSaving(true);
        try {
            const saved = await setGoal({ ...value, from: today });
            const checkIn = await checkInNow(today).catch(() => null);
            onSaved(saved, checkIn);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
            setSaving(false);
        }
    }

    return (
        <Overlay title={t("Goal and weekly check-in")} onClose={onClose} panelClassName="food-dialog">
            <form className="food-form" onSubmit={submit} noValidate>
                <div className="tool-field">
                    <span>{t("Goal")}</span>
                    <div className="segmented tool-segmented" role="radiogroup" aria-label={t("Goal")}>
                        {GOALS.map(g => (
                            <button key={g.value} type="button" role="radio" aria-checked={value.goal === g.value}
                                className={`segmented-item${value.goal === g.value ? " active" : ""}`} onClick={() => pickGoal(g.value)}>
                                {g.label}
                            </button>
                        ))}
                    </div>
                </div>

                {value.goal !== "Maintain" && (
                    <div className="tool-field">
                        <span>{t("Rate")}{" "}<em>{t("% of body weight per week")}</em></span>
                        <div className="segmented tool-segmented" role="radiogroup" aria-label={t("Rate per week")}>
                            {rates.map(r => (
                                <button key={r} type="button" role="radio" aria-checked={value.ratePct === r}
                                    className={`segmented-item${value.ratePct === r ? " active" : ""}`}
                                    onClick={() => setValue(v => ({ ...v, ratePct: r }))}>
                                    {num(r)}%
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="food-macro-fields">
                    <div className="tool-field">
                        <span id={`${uid}-protein`}>{t("Protein")}</span>
                        <Select bare aria-labelledby={`${uid}-protein`} value={String(value.proteinPerKg)} onChange={p => setValue(v => ({ ...v, proteinPerKg: Number(p) }))}
                            options={(PROTEIN_OPTIONS.includes(value.proteinPerKg) ? PROTEIN_OPTIONS : [...PROTEIN_OPTIONS, value.proteinPerKg].sort())
                                .map(p => ({ value: String(p), label: t("{value} g per kg", { value: num(p) }) }))} />
                    </div>
                    <div className="tool-field">
                        <span id={`${uid}-checkin`}>{t("Check-in day")}</span>
                        <Select bare aria-labelledby={`${uid}-checkin`} value={value.checkInDay} onChange={d => setValue(v => ({ ...v, checkInDay: d as Weekday }))}
                            options={WEEKDAYS.map((d, i) => ({ value: d, label: weekdayName(i) }))} />
                    </div>
                </div>

                <div className="tool-field">
                    <span>{t("Carbs and fat")}</span>
                    <div className="segmented tool-segmented" role="radiogroup" aria-label={t("Carbs and fat")}>
                        {SPLITS.map(s => (
                            <button key={s.value} type="button" role="radio" aria-checked={value.split === s.value}
                                className={`segmented-item${value.split === s.value ? " active" : ""}`}
                                onClick={() => setValue(v => ({ ...v, split: s.value }))}>
                                {s.label}
                            </button>
                        ))}
                    </div>
                </div>

                {splitAvailable && (
                    <>
                        <div className="tool-field">
                            <span>{t("Calories")}</span>
                            <div className="segmented tool-segmented food-day-split" role="radiogroup" aria-label={t("Calories per day")}>
                                <button type="button" role="radio" aria-checked={shift === 0}
                                    className={`segmented-item${shift === 0 ? " active" : ""}`}
                                    onClick={() => setValue(v => ({ ...v, trainingShiftPct: 0 }))}>
                                    {t("Same every day")}
                                </button>
                                <button type="button" role="radio" aria-checked={shift > 0}
                                    className={`segmented-item${shift > 0 ? " active" : ""}`}
                                    onClick={() => setValue(v => ({ ...v, trainingShiftPct: v.trainingShiftPct || 10 }))}>
                                    {t("More on training days")}
                                </button>
                            </div>
                        </div>
                        {shift > 0 && (
                            <div className="tool-field">
                                <span>{t("On training days")}{" "}<em>{t("rest days get less")}</em></span>
                                <div className="segmented tool-segmented" role="radiogroup" aria-label={t("Extra on training days")}>
                                    {SHIFTS.map(s => (
                                        <button key={s} type="button" role="radio" aria-checked={shift === s}
                                            className={`segmented-item${shift === s ? " active" : ""}`}
                                            onClick={() => setValue(v => ({ ...v, trainingShiftPct: s }))}>
                                            +{s}%
                                        </button>
                                    ))}
                                </div>
                                <p className="tool-hint">{t("The week adds up to the same. A day counts as a training day once you log a workout.")}</p>
                            </div>
                        )}
                    </>
                )}

                <p className="tool-hint">
                    {t("Every {checkInDay} Bloom suggests calories and macros from what you actually burn and your goal. You accept, edit or skip it; nothing changes on its own.", { checkInDay: weekdayName(WEEKDAYS.indexOf(value.checkInDay)) })}
                </p>
                {error && <p className="food-error" role="alert">{error}</p>}
                <div className="food-actions">
                    <button type="button" className="food-text-btn" onClick={onClose}>{t("Cancel")}</button>
                    <button type="submit" className="button-component green food-primary" disabled={saving}>{saving ? t("Saving…") : t("Save goal")}</button>
                </div>
            </form>
        </Overlay>
    );
}

export default GoalDialog;
