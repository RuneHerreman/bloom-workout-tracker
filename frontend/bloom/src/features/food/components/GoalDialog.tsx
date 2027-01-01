import Segmented from "../../../components/general/Segmented.tsx";
import Field from "../../../components/ui/Field.tsx";
import Button from "../../../components/ui/Button.tsx";
import { useId, useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { CheckInData, MacroSplit, NutritionGoalData, Weekday, WeightGoal } from "../types.ts";
import { checkInNow, setGoal } from "../api.ts";
import { DEFAULT_RATE, PROTEIN_OPTIONS, RATES, savedMacroGoal } from "../../tool-pages/macros/macroPlan.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { PROTEIN_DEFAULT } from "../../../utils/bodyMath.ts";
import Select from "../../../components/ui/Select.tsx";
import SheetActions from "../../../components/ui/SheetActions.tsx";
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
    // A plan made for a date has a rate of its own, between the usual ones.
    const usual = RATES[key(value.goal)];
    const own = goal?.goal === value.goal && !usual.includes(goal.ratePct) ? [goal.ratePct] : [];
    const rates = [...usual, ...own].sort((a, b) => a - b);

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
                <Field label={t("Goal")}>
                    <Segmented label={t("Goal")} fill value={value.goal} onChange={pickGoal} options={GOALS} />
                </Field>

                {value.goal !== "Maintain" && (
                    <Field label={<>{t("Rate")}{" "}<em>{t("% of body weight per week")}</em></>}>
                        <Segmented label={t("Rate per week")} fill value={String(value.ratePct)} onChange={r => setValue(v => ({ ...v, ratePct: Number(r) }))}
                            options={rates.map(r => ({ value: String(r), label: `${num(r)}%` }))} />
                    </Field>
                )}

                <div className="food-macro-fields">
                    <Field label={t("Protein")}>
                        <Select aria-labelledby={`${uid}-protein`} value={String(value.proteinPerKg)} onChange={p => setValue(v => ({ ...v, proteinPerKg: Number(p) }))}
                            options={(PROTEIN_OPTIONS.includes(value.proteinPerKg) ? PROTEIN_OPTIONS : [...PROTEIN_OPTIONS, value.proteinPerKg].sort())
                                .map(p => ({ value: String(p), label: t("{value} g per kg", { value: num(p) }) }))} />
                    </Field>
                    <Field label={t("Check-in day")} info={t("Every {checkInDay} Bloom suggests calories and macros from what you actually burn and your goal. You accept, edit or skip it; nothing changes on its own.", { checkInDay: weekdayName(WEEKDAYS.indexOf(value.checkInDay)) })}>
                        <Select aria-labelledby={`${uid}-checkin`} value={value.checkInDay} onChange={d => setValue(v => ({ ...v, checkInDay: d as Weekday }))}
                            options={WEEKDAYS.map((d, i) => ({ value: d, label: weekdayName(i) }))} />
                    </Field>
                </div>

                <Field label={t("Carbs and fat")}>
                    <Segmented label={t("Carbs and fat")} fill value={value.split} onChange={split => setValue(v => ({ ...v, split }))} options={SPLITS} />
                </Field>

                {splitAvailable && (
                    <>
                        <Field label={t("Calories")}>
                            <Segmented label={t("Calories per day")} fill value={shift > 0 ? "training" : "same"}
                                onChange={x => setValue(v => ({ ...v, trainingShiftPct: x === "same" ? 0 : v.trainingShiftPct || 10 }))}
                                options={[{ value: "same", label: t("Same every day") }, { value: "training", label: t("More on training days") }]} />
                        </Field>
                        {shift > 0 && (
                            <Field label={<>{t("On training days")}{" "}<em>{t("rest days get less")}</em></>} info={t("The week adds up to the same. A day counts as a training day once you log a workout.")}>
                                <Segmented label={t("Extra on training days")} fill value={String(shift)} onChange={x => setValue(v => ({ ...v, trainingShiftPct: Number(x) }))}
                                    options={SHIFTS.map(x => ({ value: String(x), label: `+${x}%` }))} />
                            </Field>
                        )}
                    </>
                )}

                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <SheetActions>
                    <Button variant="primary" type="submit" disabled={saving}>{saving ? t("Saving…") : t("Save goal")}</Button>
                </SheetActions>
            </form>
        </Overlay>
    );
}

export default GoalDialog;
