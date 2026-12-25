import { useMemo, useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Button from "../../../components/ui/Button.tsx";
import Combobox from "../../../components/ui/Combobox.tsx";
import Field, { FieldGrid } from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import Select from "../../../components/ui/Select.tsx";
import type { Exercise } from "../../exercises/api.ts";
import type { LoggedWorkout } from "../../logbook/api.ts";
import { createGoal, type CreateGoalBody, type GoalKind } from "../api.ts";
import { dayFrom } from "../days.ts";
import { isBody, parseNumber, parseTime } from "../goalText.ts";
import DatePicker from "../../../components/ui/DatePicker.tsx";
import {t} from "../../../i18n/index.ts";

const KINDS: { value: GoalKind; label: string }[] = [
    { value: "Lift", label: t("Lift a weight") },
    { value: "BodyWeight", label: t("Reach a body weight") },
    { value: "BodyFat", label: t("Reach a body fat %") },
    { value: "CardioTime", label: t("Cover a distance in a time") },
    { value: "Frequency", label: t("Train every week") },
    { value: "Distance", label: t("Cover a distance every month") },
];

const TARGET: Record<GoalKind, { label: string; unit?: string; placeholder: string }> = {
    Lift: { label: t("Weight"), unit: "kg", placeholder: "140" },
    BodyWeight: { label: t("Body weight"), unit: "kg", placeholder: "75" },
    BodyFat: { label: t("Body fat"), unit: "%", placeholder: "15" },
    CardioTime: { label: t("Time (h:mm:ss)"), placeholder: "50:00" },
    Frequency: { label: t("Sessions a week"), placeholder: "3" },
    Distance: { label: t("Distance a month"), unit: "km", placeholder: "100" },
};

/** The exercises to pick from: the ones you log first. */
function choices(exercises: Exercise[], logs: LoggedWorkout[], cardio: boolean): { yours: Exercise[]; others: Exercise[] } {
    const used = new Set(logs.flatMap(l => l.exercises.map(e => e.exerciseId)));
    const fitting = exercises.filter(e => (e.type === "Cardio") === cardio).sort((a, b) => a.name.localeCompare(b.name));
    return { yours: fitting.filter(e => used.has(e.id)), others: fitting.filter(e => !used.has(e.id)) };
}

interface GoalDialogProps {
    exercises: Exercise[];
    logs: LoggedWorkout[];
    onClose: () => void;
    onCreated: () => void;
}

function GoalDialog({ exercises, logs, onClose, onCreated }: GoalDialogProps) {
    const [kind, setKind] = useState<GoalKind>("Lift");
    const [target, setTarget] = useState("");
    const [exerciseId, setExerciseId] = useState("");
    const [estimated, setEstimated] = useState(false);
    const [reps, setReps] = useState("1");
    const [distance, setDistance] = useState("10");
    const [weeks, setWeeks] = useState("4");
    const [months, setMonths] = useState("1");
    const [deadline, setDeadline] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const needsExercise = kind === "Lift" || kind === "CardioTime";
    const { yours, others } = useMemo(() => choices(exercises, logs, kind !== "Lift"), [exercises, logs, kind]);
    const field = TARGET[kind];

    function pickKind(next: GoalKind) {
        setKind(next);
        setTarget("");
        setExerciseId("");
        setError(null);
    }

    /** The goal as filled in, or what's wrong with it. */
    function read(): Omit<CreateGoalBody, "today"> | string {
        const value = kind === "CardioTime" ? parseTime(target) : parseNumber(target);
        if (needsExercise && !exerciseId) return t("Pick an exercise.");
        if (value == null) return kind === "CardioTime" ? t("Enter a time, like 50:00.") : t("Enter a number for {value}.", { value: field.label.toLowerCase() });
        const body: Omit<CreateGoalBody, "today"> = { kind, target: value, deadline: deadline || null, exerciseId: isBody(kind) || kind === "Frequency" ? null : exerciseId || null };
        if (kind === "Lift" && !estimated) {
            const n = parseNumber(reps);
            if (n == null || !Number.isInteger(n)) return t("Enter a whole number of reps.");
            body.reps = n;
        }
        if (kind === "CardioTime") {
            const km = parseNumber(distance);
            if (km == null) return t("Enter a distance.");
            body.distanceKm = km;
        }
        if (kind === "Frequency" || kind === "Distance") {
            const n = parseNumber(kind === "Frequency" ? weeks : months);
            if (n == null || !Number.isInteger(n)) return t("Enter a whole number of {value}.", { value: kind === "Frequency" ? t("weeks") : t("months") });
            body.periods = n;
        }
        return body;
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        const body = read();
        if (typeof body === "string") { setError(body); return; }
        setError(null);
        setSaving(true);
        try {
            await createGoal(body);
            onCreated();
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
            setSaving(false);
        }
    }

    const text = (label: string, value: string, set: (v: string) => void, unit?: string, placeholder?: string, time = false) => (
        <Field label={label}>
            <Input type="text" inputMode={time ? "text" : "decimal"} autoComplete="off" value={value} placeholder={placeholder}
                suffix={unit} onChange={e => set(e.target.value)} />
        </Field>
    );
    const exerciseOptions = [
        ...yours.map(x => ({ value: x.id, label: x.name, group: t("You log these") })),
        ...others.map(x => ({ value: x.id, label: x.name, group: yours.length ? t("Other exercises") : undefined })),
    ];

    return (
        <Overlay title={t("New goal")} onClose={onClose} panelClassName="goal-dialog">
            <form className="goal-form" onSubmit={submit} noValidate>
                <Field label={t("I want to")}>
                    <Select value={kind} options={KINDS} onChange={v => pickKind(v as GoalKind)} />
                </Field>

                {(needsExercise || kind === "Distance") && (
                    <Field label={t("Exercise")}>
                        <Combobox options={exerciseOptions} value={exerciseId} onChange={setExerciseId}
                            placeholder={needsExercise ? t("Pick an exercise") : t("All cardio")} noneLabel={needsExercise ? undefined : t("All cardio")} />
                    </Field>
                )}

                {kind === "Lift" && (
                    <Segmented label={t("What counts")} fill value={estimated ? "e1rm" : "reps"} onChange={v => setEstimated(v === "e1rm")}
                        options={[{ value: "reps", label: t("Weight × reps") }, { value: "e1rm", label: t("Estimated 1RM") }]} />
                )}

                <FieldGrid>
                    {kind === "CardioTime" && text(t("Distance"), distance, setDistance, "km", "10")}
                    {text(field.label, target, setTarget, field.unit, field.placeholder, kind === "CardioTime")}
                    {kind === "Lift" && !estimated && text(t("Reps"), reps, setReps)}
                    {kind === "Frequency" && text(t("Weeks in a row"), weeks, setWeeks)}
                    {kind === "Distance" && text(t("Months in a row"), months, setMonths)}
                </FieldGrid>

                {kind === "Lift" && exercises.find(x => x.id === exerciseId)?.bodyweightShare != null && (
                    <p className="goal-hint">{t("Counts your body weight: the goal is the total you lift.")}</p>
                )}

                <Field label={t("Deadline (optional)")}>
                    <DatePicker value={deadline} min={dayFrom(1)} onChange={setDeadline} placeholder={t("No deadline")} />
                </Field>

                {isBody(kind) && <p className="goal-hint">{t("Starts from your last weigh-in. Your calorie targets stay as they are.")}</p>}
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <div className="goal-actions end">
                    <Button variant="ghost" onClick={onClose}>{t("Cancel")}</Button>
                    <Button type="submit" variant="primary" busy={saving}>{t("Set goal")}</Button>
                </div>
            </form>
        </Overlay>
    );
}

export default GoalDialog;
