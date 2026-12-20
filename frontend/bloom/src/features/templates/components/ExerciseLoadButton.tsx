import { useEffect, useRef, useState } from "react";
import { Dumbbell } from "../../../components/icons/index.tsx";
import Field from "../../../components/ui/Field.tsx";
import Select from "../../../components/ui/Select.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { getExercisePlan, setExerciseWeightStep, type LoadStyle, type SessionPlanExerciseData } from "../api.ts";
import { localToday } from "../../body/api.ts";
import { t } from "../../../i18n/index.ts";

const STYLES = { TopSetBackOff: t("Top set + back-offs"), SameRir: t("Same RIR every set") } as const;
const PERCENTS = [5, 8, 10, 12, 15, 20];
const STEPS: Record<string, number[]> = { kg: [1.25, 2, 2.5, 5], lbs: [2.5, 5, 10] };

interface ExerciseLoadButtonProps {
    exerciseId: string;
    loadStyle: LoadStyle | null | undefined;
    backOffPercent: number | null | undefined;
    onChange: (loadStyle: LoadStyle | null, backOffPercent: number | null) => void;
}

/**
 * How this exercise's suggested weights spread over its sets (#89): the default from Settings, or its own. The button
 * says only what differs from the default, so most exercises show just "Weights". The weight step (#340) belongs to
 * the exercise, not this template, so it saves at once.
 */
function ExerciseLoadButton({ exerciseId, loadStyle, backOffPercent, onChange }: ExerciseLoadButtonProps) {
    const { preferences } = usePreferences();
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    const [plan, setPlan] = useState<SessionPlanExerciseData>();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (!open) return;
        let live = true;
        // No step field when the plan can't be read (offline, never opened before).
        getExercisePlan(exerciseId, localToday()).then(o => { if (live) setPlan(o.exercise); }, () => {});
        return () => { live = false; };
    }, [open, exerciseId]);

    function changeStep(step: number | null) {
        const before = plan!;
        setPlan({ ...before, chosenWeightStep: step });
        setFailed(false);
        setExerciseWeightStep(exerciseId, step).catch(() => {
            setPlan(before);
            setFailed(true);
        });
    }

    const amount = (step: number) => `${step} ${plan?.weightUnit === "lbs" ? "lb" : "kg"}`;
    const defaults = preferences.loggingAids;
    const style = loadStyle ?? defaults.loadStyle;
    const own = loadStyle != null || backOffPercent != null;
    const text = !own ? t("Weights")
        : style === "SameRir" ? STYLES.SameRir
        : t("Back-offs -{value}%", { value: backOffPercent ?? defaults.backOffPercent });

    return (
        <>
            <button ref={anchor} type="button" className="button-component modern" aria-haspopup="dialog" aria-expanded={open}
                onClick={() => setOpen(o => !o)}>
                <Dumbbell size={14} aria-hidden />
                <span>{text}</span>
            </button>
            {open && (
                <Sheet title={t("Suggested weights")} anchor={anchor} width={17.5} onClose={() => { setOpen(false); anchor.current?.focus(); }}>
                    <div className="load-style-fields">
                        <Field label={t("Working sets")}>
                            <Select size="sm" value={loadStyle ?? ""}
                                options={[{ value: "", label: t("Default ({value})", { value: STYLES[defaults.loadStyle] }) },
                                    ...Object.entries(STYLES).map(([value, label]) => ({ value, label }))]}
                                onChange={v => onChange(v === "" ? null : v as LoadStyle, backOffPercent ?? null)} />
                        </Field>
                        {style === "TopSetBackOff" && (
                            <Field label={t("Back-off sets")}>
                                <Select size="sm" value={backOffPercent == null ? "" : String(backOffPercent)}
                                    options={[{ value: "", label: t("Default ({value})", { value: `-${defaults.backOffPercent}%` }) },
                                        ...PERCENTS.map(n => ({ value: String(n), label: `-${n}%` }))]}
                                    onChange={v => onChange(loadStyle ?? null, v === "" ? null : Number(v))} />
                            </Field>
                        )}
                        {plan && (
                            <Field label={t("Weight step")}>
                                <Select size="sm" value={plan.chosenWeightStep == null ? "" : String(plan.chosenWeightStep)}
                                    options={[{
                                        value: "",
                                        label: plan.learnedWeightStep != null
                                            ? t("Learned ({value})", { value: amount(plan.learnedWeightStep) })
                                            : t("Default ({value})", { value: amount(plan.weightUnit === "lbs" ? 5 : 2.5) }),
                                    },
                                    ...(STEPS[plan.weightUnit] ?? STEPS.kg).map(n => ({ value: String(n), label: amount(n) }))]}
                                    onChange={v => changeStep(v === "" ? null : Number(v))} />
                            </Field>
                        )}
                        {failed && <p role="alert">{t("Couldn't save the weight step.")}</p>}
                    </div>
                </Sheet>
            )}
        </>
    );
}

export default ExerciseLoadButton;
