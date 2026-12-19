import { useRef, useState, useEffect } from "react";
import { ArrowLeft, Trash2, Check } from "../../../components/icons/index.tsx";
import type { ExerciseType } from "../../../types.ts";
import type { Exercise } from "../api.ts";
import { createCustomExercise, updateCustomExercise, deleteCustomExercise } from "../api.ts";
import { mainFirst, normalizeMuscles } from "../muscles.ts";
import MuscleTreePicker from "./MuscleTreePicker.tsx";
import "../exercises.css";
import Button from "../../../components/ui/Button.tsx";
import Field from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import Textarea from "../../../components/ui/Textarea.tsx";
import SettingRow from "../../../components/ui/SettingRow.tsx";
import Chip from "../../../components/ui/Chip.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import {t} from "../../../i18n/index.ts";

const TYPES: { value: ExerciseType; label: string; hint: string }[] = [
    { value: "Strength",   label: t("Strength"),   hint: t("Reps × weight") },
    { value: "Cardio",     label: t("Cardio"),     hint: t("Distance & time") },
    { value: "Plyometric", label: t("Plyometric"), hint: t("Explosive reps") },
];

interface ExerciseFormProps {
    /** Exercise being edited; omit to create a new one. */
    exercise?: Exercise;
    /** Pre-filled name, e.g. from the library search box. */
    initialName?: string;
    /** All muscles used in the catalog; names outside the muscle tree are offered under "Other". */
    knownMuscles: string[];
    onSaved: (exercise: Exercise) => void;
    onDeleted?: (exerciseId: string) => void;
    onCancel: () => void;
    /** Text of the back link; the library is where the form usually opens from. */
    backLabel?: string;
    /** Button text when creating; in the library a new exercise is also added to the workout. */
    createLabel?: string;
}

function ExerciseForm({ exercise, initialName = "", knownMuscles, onSaved, onDeleted, onCancel, backLabel = t("Back to library"), createLabel = t("Create & add") }: ExerciseFormProps) {
    const editing = !!exercise;
    const [name, setName] = useState(exercise?.name ?? initialName);
    const [type, setType] = useState<ExerciseType>(exercise?.type ?? "Strength");
    const [muscles, setMuscles] = useState<string[]>(() => normalizeMuscles(exercise?.targetMuscles ?? []));
    const [picked, setPicked] = useState<string[]>(() => exercise?.mainMuscles ?? []);
    const [description, setDescription] = useState(exercise?.description ?? "");
    const [bodyweight, setBodyweight] = useState(exercise?.bodyweightShare != null);
    const [sharePct, setSharePct] = useState(String(Math.round((exercise?.bodyweightShare ?? 1) * 1000) / 10));
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [touched, setTouched] = useState(false);
    const nameRef = useRef<HTMLInputElement>(null);

    useEffect(() => { nameRef.current?.focus(); }, []);

    // What it mainly works: the ticked ones still listed, else the first listed.
    const main = mainFirst(muscles, picked).mainMuscles;
    function toggleMain(m: string) {
        if (main.includes(m)) { if (main.length > 1) setPicked(main.filter(x => x !== m)); }
        else if (main.length < 2) setPicked([...main, m]);
    }

    const share = Number(sharePct) / 100;
    const isBodyweight = bodyweight && type !== "Cardio";
    const errors = {
        share: isBodyweight && !(share >= 0.01 && share <= 1) ? t("Between 1 and 100%") : null,
        name: name.trim() === "" ? t("Give your exercise a name") : null,
        muscles: muscles.length === 0 ? t("Pick at least one area or muscle") : null,
        description: description.trim() === "" ? t("Add a short description or cue") : null,
    };
    const valid = !errors.name && !errors.share && !errors.muscles && !errors.description;

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setTouched(true);
        if (!valid || saving) return;
        setSaving(true);
        setError(null);
        const body = { name: name.trim(), type, ...mainFirst(muscles, main), description: description.trim(), bodyweightShare: isBodyweight ? share : null };
        try {
            const saved = editing
                ? await updateCustomExercise(exercise.id, body)
                : await createCustomExercise(body);
            onSaved(saved);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Could not save exercise"));
            setSaving(false);
        }
    }

    async function handleDelete() {
        if (!exercise) return;
        setSaving(true);
        try {
            await deleteCustomExercise(exercise.id);
            onDeleted?.(exercise.id);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Could not delete exercise"));
            setSaving(false);
            setConfirmDelete(false);
        }
    }

    return (
        <form className="exercise-form" onSubmit={handleSubmit} noValidate aria-label={editing ? t("Edit exercise") : t("New exercise")}>
            <div className="exercise-form-top">
                <Button variant="ghost" size="sm" icon={<ArrowLeft aria-hidden />} onClick={onCancel}>{backLabel}</Button>
                <h3 className="exercise-form-title">{editing ? t("Edit exercise") : t("New exercise")}</h3>
            </div>

            {error && <div className="error-banner">{error}</div>}

            <Field label={t("Name")} error={touched ? errors.name : null}>
                <Input ref={nameRef} value={name} maxLength={100} placeholder={t("e.g. Weighted pistol squat")} onChange={e => setName(e.target.value)} />
            </Field>

            <Field label={t("Type")} info={TYPES.map(entry => `${entry.label}: ${entry.hint.toLowerCase()}`).join(" · ")}>
                <Segmented label={t("Type")} fill value={type} onChange={setType} options={TYPES.map(entry => ({ value: entry.value, label: entry.label }))} />
            </Field>

            {type !== "Cardio" && (
                <div className="exercise-form-bw">
                    <SettingRow label={t("Bodyweight exercise")} info={t("You log only the added or assisted weight.")} checked={bodyweight} onChange={setBodyweight} />
                    {bodyweight && (
                        <Field label={t("Share of body weight moved")} info={t("Pull-ups and dips move 100%, a push-up about 64%.")} error={errors.share}>
                            <Input inputMode="decimal" value={sharePct} suffix="%" onChange={e => setSharePct(e.target.value)} />
                        </Field>
                    )}
                </div>
            )}

            <MuscleTreePicker value={muscles} onChange={setMuscles} otherSuggestions={knownMuscles} error={touched ? errors.muscles : null} />

            {muscles.length > 1 && (
                <div className="ui-field exercise-form-main" role="group" aria-labelledby="exercise-form-main-label">
                    <span className="ui-field-label">
                        <span id="exercise-form-main-label">{t("Mainly works")}</span>
                        <InfoHint title={t("Mainly works")}>{t("Pick the one or two muscles it works most. The others help.")}</InfoHint>
                    </span>
                    <div className="exercise-form-main-chips">
                        {muscles.map(m => (
                            <Chip key={m} selected={main.includes(m)} disabled={!main.includes(m) && main.length >= 2} onClick={() => toggleMain(m)}>{m}</Chip>
                        ))}
                    </div>
                </div>
            )}

            <Field label={t("Description")} error={touched ? errors.description : null}>
                <Textarea value={description} maxLength={2000} rows={3} placeholder={t("How to do it, key cues")} onChange={e => setDescription(e.target.value)} />
            </Field>

            <div className="exercise-form-actions">
                {editing && onDeleted && (confirmDelete ? (
                    <>
                        <span className="exercise-form-confirm">{t("Logs using it will show “Unknown exercise”.")}</span>
                        <Button variant="ghost" onClick={() => setConfirmDelete(false)}>{t("Keep")}</Button>
                        <Button variant="danger" icon={<Trash2 aria-hidden />} disabled={saving} onClick={handleDelete}>{t("Delete")}</Button>
                    </>
                ) : (
                    <Button variant="danger-ghost" icon={<Trash2 aria-hidden />} onClick={() => setConfirmDelete(true)}>{t("Delete")}</Button>
                ))}
                {!confirmDelete && (
                    <Button type="submit" variant="primary" className="exercise-form-submit" icon={<Check aria-hidden />} busy={saving}>
                        {editing ? t("Save changes") : createLabel}
                    </Button>
                )}
            </div>
        </form>
    );
}

export default ExerciseForm;
