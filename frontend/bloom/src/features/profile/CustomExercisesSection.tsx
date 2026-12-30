import { useEffect, useMemo, useState } from "react";
import { searchExercises, peekExercises, type Exercise } from "../exercises/api.ts";
import { getLogsOfEveryKind, peekLogsOfEveryKind, type LoggedWorkout } from "../logbook/api.ts";
import ExerciseForm from "../exercises/components/ExerciseForm.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import KindIcon, { type TrainingKind } from "../../components/ui/KindIcon.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { Plus } from "../../components/icons/index.tsx";
import {t} from "../../i18n/index.ts";

const byName = (a: Exercise, b: Exercise) => a.name.localeCompare(b.name);

/** The exercises you made yourself and how often each is used; a row opens the library's form to change or delete it. */
function CustomExercisesSection() {
    const [all, setAll] = useState<Exercise[]>(() => peekExercises() ?? []);
    const [logs, setLogs] = useState<LoggedWorkout[] | null>(() => peekLogsOfEveryKind() ?? null);
    const [loaded, setLoaded] = useState(() => !!peekExercises());
    const [editing, setEditing] = useState<Exercise | "new" | null>(null);
    const { showToast } = useToast();

    useEffect(() => {
        searchExercises().then(e => { setAll(e); setLoaded(true); }).catch(() => setLoaded(true));
        getLogsOfEveryKind().then(setLogs).catch(() => null);
    }, []);

    const mine = useMemo(() => all.filter(e => e.isCustom).sort(byName), [all]);
    const knownMuscles = useMemo(() => [...new Set(all.flatMap(e => e.targetMuscles))].sort(), [all]);
    const uses = useMemo(() => {
        const count = new Map<string, number>();
        for (const log of logs ?? []) {
            for (const id of new Set(log.exercises.map(x => x.exerciseId))) count.set(id, (count.get(id) ?? 0) + 1);
        }
        return count;
    }, [logs]);

    function saved(ex: Exercise) {
        setAll(prev => (prev.some(e => e.id === ex.id) ? prev.map(e => (e.id === ex.id ? ex : e)) : [...prev, ex]));
        showToast({ message: editing === "new" ? t("Added “{name}”.", { name: ex.name }) : t("Saved “{name}”.", { name: ex.name }) });
        setEditing(null);
    }
    function deleted(id: string) {
        const name = all.find(e => e.id === id)?.name;
        setAll(prev => prev.filter(e => e.id !== id));
        if (name) showToast({ message: t("Deleted “{name}”.", { name }) });
        setEditing(null);
    }

    return (
        <Card as="section" className="profile-section" id="exercises">
            <CardHeader title={t("My exercises")}
                action={<Button variant="soft" size="sm" iconOnly label={t("New exercise")} icon={<Plus aria-hidden />} onClick={() => setEditing("new")} />} />

            {!loaded ? <SkeletonRows count={2} height="3.25rem" label={t("Loading")} /> : mine.length === 0 ? (
                <EmptyState ghost="rows">{t("None yet")}</EmptyState>
            ) : (
                <ListCard flat label={t("My exercises")}>
                    {mine.map(e => {
                        const n = uses.get(e.id) ?? 0;
                        return (
                            <ListCardItem key={e.id} leading={<KindIcon kind={e.type.toLowerCase() as TrainingKind} exercise={e} decorative />}
                                trailing={logs && <span className="ui-row-value"><b>{n}</b> {n === 1 ? t("workout") : t("workouts")}</span>}
                                onClick={() => setEditing(e)}>
                                <span className="ui-row-title">{e.name}</span>
                                <span className="ui-row-sub">{e.targetMuscles.join(", ") || t("No muscles")}</span>
                            </ListCardItem>
                        );
                    })}
                </ListCard>
            )}

            {editing && (
                <Overlay title={editing === "new" ? t("New exercise") : t("Edit exercise")} panelClassName="form-dialog" onClose={() => setEditing(null)}>
                    <ExerciseForm
                        exercise={editing === "new" ? undefined : editing}
                        knownMuscles={knownMuscles}
                        createLabel={t("Create exercise")}
                        onSaved={saved}
                        onDeleted={deleted}
                    />
                </Overlay>
            )}
        </Card>
    );
}

export default CustomExercisesSection;
