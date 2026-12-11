import { useMemo, useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { Exercise } from "../../exercises/api.ts";
import type { LoggedWorkout } from "../../logbook/api.ts";
import { createGoal, type CreateGoalBody, type GoalKind } from "../api.ts";
import { dayFrom } from "../days.ts";
import { isBody, parseNumber, parseTime } from "../goalText.ts";

const KINDS: { value: GoalKind; label: string }[] = [
    { value: "Lift", label: "Lift a weight" },
    { value: "BodyWeight", label: "Reach a body weight" },
    { value: "BodyFat", label: "Reach a body fat %" },
    { value: "CardioTime", label: "Cover a distance in a time" },
    { value: "Frequency", label: "Train every week" },
    { value: "Distance", label: "Cover a distance every month" },
];

const TARGET: Record<GoalKind, { label: string; unit?: string; placeholder: string }> = {
    Lift: { label: "Weight", unit: "kg", placeholder: "140" },
    BodyWeight: { label: "Body weight", unit: "kg", placeholder: "75" },
    BodyFat: { label: "Body fat", unit: "%", placeholder: "15" },
    CardioTime: { label: "Time (h:mm:ss)", placeholder: "50:00" },
    Frequency: { label: "Sessions a week", placeholder: "3" },
    Distance: { label: "Distance a month", unit: "km", placeholder: "100" },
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
        if (needsExercise && !exerciseId) return "Pick an exercise.";
        if (value == null) return kind === "CardioTime" ? "Enter a time, like 50:00." : `Enter a number for ${field.label.toLowerCase()}.`;
        const body: Omit<CreateGoalBody, "today"> = { kind, target: value, deadline: deadline || null, exerciseId: isBody(kind) || kind === "Frequency" ? null : exerciseId || null };
        if (kind === "Lift" && !estimated) {
            const n = parseNumber(reps);
            if (n == null || !Number.isInteger(n)) return "Enter a whole number of reps.";
            body.reps = n;
        }
        if (kind === "CardioTime") {
            const km = parseNumber(distance);
            if (km == null) return "Enter a distance.";
            body.distanceKm = km;
        }
        if (kind === "Frequency" || kind === "Distance") {
            const n = parseNumber(kind === "Frequency" ? weeks : months);
            if (n == null || !Number.isInteger(n)) return `Enter a whole number of ${kind === "Frequency" ? "weeks" : "months"}.`;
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
            setError((err as { error?: string })?.error ?? "Couldn't save, try again.");
            setSaving(false);
        }
    }

    const text = (label: string, value: string, set: (v: string) => void, unit?: string, placeholder?: string) => (
        <label className="tool-field">
            <span>{label}</span>
            <span className={unit ? "tool-input-unit" : undefined}>
                <input type="text" inputMode={kind === "CardioTime" && value === target && set === setTarget ? "text" : "decimal"} autoComplete="off" value={value} placeholder={placeholder} onChange={e => set(e.target.value)} />
                {unit && <span aria-hidden>{unit}</span>}
            </span>
        </label>
    );

    return (
        <Overlay title="New goal" onClose={onClose} panelClassName="goal-dialog">
            <form className="goal-form" onSubmit={submit} noValidate>
                <label className="tool-field">
                    <span>I want to</span>
                    <select value={kind} onChange={e => pickKind(e.target.value as GoalKind)}>
                        {KINDS.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
                    </select>
                </label>

                {(needsExercise || kind === "Distance") && (
                    <label className="tool-field">
                        <span>Exercise</span>
                        <select value={exerciseId} onChange={e => setExerciseId(e.target.value)}>
                            <option value="">{needsExercise ? "Pick an exercise" : "All cardio"}</option>
                            {yours.length > 0 && <optgroup label="You log these">{yours.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
                            {others.length > 0 && <optgroup label="Other exercises">{others.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
                        </select>
                    </label>
                )}

                {kind === "Lift" && (
                    <div className="segmented tool-segmented" role="radiogroup" aria-label="What counts">
                        {[false, true].map(e1rm => (
                            <button key={String(e1rm)} type="button" role="radio" aria-checked={estimated === e1rm}
                                className={`segmented-item${estimated === e1rm ? " active" : ""}`} onClick={() => setEstimated(e1rm)}>
                                {e1rm ? "Estimated 1RM" : "Weight × reps"}
                            </button>
                        ))}
                    </div>
                )}

                <div className="tool-field-row">
                    {kind === "CardioTime" && text("Distance", distance, setDistance, "km", "10")}
                    {text(field.label, target, setTarget, field.unit, field.placeholder)}
                    {kind === "Lift" && !estimated && text("Reps", reps, setReps)}
                    {kind === "Frequency" && text("Weeks in a row", weeks, setWeeks)}
                    {kind === "Distance" && text("Months in a row", months, setMonths)}
                </div>

                {kind === "Lift" && exercises.find(x => x.id === exerciseId)?.bodyweightShare != null && (
                    <p className="tool-hint">Count your body weight in: the goal is the total you lift, with what you add or minus the assistance.</p>
                )}

                <label className="tool-field">
                    <span>Deadline <em>optional</em></span>
                    <input type="date" value={deadline} min={dayFrom(1)} onChange={e => setDeadline(e.target.value)} />
                </label>

                {isBody(kind) && <p className="tool-hint">It starts from your last weigh-in. Your calorie targets stay as they are; those follow the goal on the Food page.</p>}
                {error && <p className="goal-error" role="alert">{error}</p>}
                <div className="goal-actions end">
                    <button type="button" className="goal-text-btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="button-component green" disabled={saving}>{saving ? "Saving…" : "Set goal"}</button>
                </div>
            </form>
        </Overlay>
    );
}

export default GoalDialog;
