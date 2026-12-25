import { useEffect, useMemo, useState } from "react";
import { searchExercises, peekExercises, type Exercise } from "../exercises/api.ts";
import { getLogs, peekLogs } from "../logbook/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import ExerciseForm from "../exercises/components/ExerciseForm.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import KindIcon, { type TrainingKind } from "../../components/ui/KindIcon.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import { Pencil, Plus } from "../../components/icons/index.tsx";
import {t} from "../../i18n/index.ts";


const byName = (a: Exercise, b: Exercise) => a.name.localeCompare(b.name);

/**
 * The exercises you made yourself, in one place: how often each is used, and
 * the same form the library uses to edit, delete or add one.
 */
function CustomExercisesSection() {
    const [all, setAll] = useState<Exercise[]>(() => peekExercises() ?? []);
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => peekLogs() ?? []);
    const [loaded, setLoaded] = useState(() => !!peekExercises());
    const [editing, setEditing] = useState<Exercise | "new" | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        searchExercises().then(e => { setAll(e); setLoaded(true); }).catch(() => setLoaded(true));
        getLogs().then(setLogs).catch(() => null);
    }, []);

    const mine = useMemo(() => all.filter(e => e.isCustom).sort(byName), [all]);
    const knownMuscles = useMemo(() => [...new Set(all.flatMap(e => e.targetMuscles))].sort(), [all]);
    const uses = useMemo(() => {
        const count = new Map<string, number>();
        for (const log of logs) {
            for (const id of new Set(log.exercises.map(x => x.exerciseId))) count.set(id, (count.get(id) ?? 0) + 1);
        }
        return count;
    }, [logs]);

    function saved(ex: Exercise) {
        setAll(prev => (prev.some(e => e.id === ex.id) ? prev.map(e => (e.id === ex.id ? ex : e)) : [...prev, ex]));
        setNotice(editing === "new" ? t("Added “{name}”.", { name: ex.name }) : t("Saved “{name}”.", { name: ex.name }));
        setEditing(null);
    }
    function deleted(id: string) {
        const name = all.find(e => e.id === id)?.name;
        setAll(prev => prev.filter(e => e.id !== id));
        setNotice(name ? t("Deleted “{name}”.", { name }) : null);
        setEditing(null);
    }

    return (
        <Card as="section" className="profile-section" id="exercises">
            <CardHeader title={t("My exercises")} action={<>
                {!editing && <Button size="sm" icon={<Plus aria-hidden />} onClick={() => { setEditing("new"); setNotice(null); }}>{t("New exercise")}</Button>}
            </>} />

            {notice && !editing && <p className="profile-ok" role="status">{notice}</p>}

            {editing ? (
                <div className="custom-ex-form">
                    <ExerciseForm
                        key={editing === "new" ? "new" : editing.id}
                        exercise={editing === "new" ? undefined : editing}
                        knownMuscles={knownMuscles}
                        backLabel={t("Back to my exercises")}
                        createLabel={t("Create exercise")}
                        onSaved={saved}
                        onDeleted={deleted}
                        onCancel={() => setEditing(null)}
                    />
                </div>
            ) : !loaded ? null : mine.length === 0 ? (
                <EmptyState ghost="rows">{t("None yet")}</EmptyState>
            ) : (
                <ul className="settings-rows custom-ex-list">
                    {mine.map(e => {
                        const n = uses.get(e.id) ?? 0;
                        return (
                            <li key={e.id} className="ui-setting">
                                <KindIcon kind={e.type.toLowerCase() as TrainingKind} discipline={e.discipline} decorative />
                                <div className="ui-setting-text">
                                    <span className="ui-setting-label">{e.name}</span>
                                    <span className="ui-setting-hint">
                                        {e.type} · {e.targetMuscles.join(", ") || t("No muscles")} · {n ? (n === 1 ? t("in {n} workout", { n }) : t("in {n} workouts", { n })) : t("not logged yet")}
                                    </span>
                                </div>
                                <Button variant="ghost" size="sm" iconOnly label={t("Edit {name}", { name: e.name })} icon={<Pencil aria-hidden />} onClick={() => { setEditing(e); setNotice(null); }} />
                            </li>
                        );
                    })}
                </ul>
            )}
        </Card>
    );
}

export default CustomExercisesSection;
