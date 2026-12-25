import EmptyState from "../../components/ui/EmptyState.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import Card from "../../components/ui/Card.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { peekExercises, searchExercises, type Exercise } from "../exercises/api.ts";
import { getLogs, peekLogs, type LoggedWorkout } from "../logbook/api.ts";
import { getGoals, type GoalData } from "./api.ts";
import { sortGoals } from "./goalText.ts";
import GoalCard from "./components/GoalCard.tsx";
import GoalDialog from "./components/GoalDialog.tsx";
import "../../assets/css/tools-shared.css";
import "./goals.css";
import {t} from "../../i18n/index.ts";

/** Your goals, as the last section of Insights: progress per goal, open one for its chart and what to do next. */
function GoalsSection() {
    const [goals, setGoals] = useState<GoalData[] | null>(null);
    const [exercises, setExercises] = useState<Exercise[]>(() => peekExercises() ?? []);
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => peekLogs() ?? []);
    const [failed, setFailed] = useState(false);
    const [adding, setAdding] = useState(false);

    const load = useCallback(() => getGoals()
        .then(g => { setGoals(g); setFailed(false); })
        .catch(() => setFailed(true)), []);

    useEffect(() => {
        void load();
        searchExercises().then(setExercises).catch(() => null);
        getLogs().then(setLogs).catch(() => null);
    }, [load]);

    const names = useMemo(() => new Map(exercises.map(e => [e.id, e.name])), [exercises]);
    const nameOf = (g: GoalData) => names.get(g.exerciseId ?? "");
    // What you're working toward stays in view; reached goals fold away like archived ones (the dashboard says "Goal reached").
    const open = useMemo(() => sortGoals((goals ?? []).filter(g => g.status !== "Archived" && g.status !== "Achieved")), [goals]);
    const reached = (goals ?? []).filter(g => g.status === "Achieved");
    const archived = (goals ?? []).filter(g => g.status === "Archived");

    return (
        <section className="dash-section goals-section" aria-labelledby="ins-goals">
            <SectionHeader id="ins-goals" title={t("Goals")}
                actions={<Button variant="soft" size="sm" icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>{t("New goal")}</Button>} />
            <div className="goals-body">
                {failed && <LoadFailed onRetry={() => void load()}>{t("Couldn't load your goals.")}</LoadFailed>}
                {!goals && !failed && <div role="status" aria-label={t("Loading goals")}><Skeleton height="7rem" radius="var(--radius-lg)" /></div>}
                {goals && open.length === 0 && reached.length === 0 && (
                    <Card><EmptyState>{t("No goals yet. Try \"squat 140 kg by June\".")}</EmptyState></Card>
                )}
                {open.length > 0 && (
                    <ul className="goal-list">
                        {open.map(g => <GoalCard key={g.id} goal={g} exercise={nameOf(g)} onChanged={load} />)}
                    </ul>
                )}
                {reached.length > 0 && (
                    <details className="goals-archived">
                        <summary>{t("Reached ({count})", { count: reached.length })}</summary>
                        <ul className="goal-list">
                            {reached.map(g => <GoalCard key={g.id} goal={g} exercise={nameOf(g)} onChanged={load} />)}
                        </ul>
                    </details>
                )}
                {archived.length > 0 && (
                    <details className="goals-archived">
                        <summary>{t("Archived ({count})", { count: archived.length })}</summary>
                        <ul className="goal-list">
                            {archived.map(g => <GoalCard key={g.id} goal={g} exercise={nameOf(g)} onChanged={load} />)}
                        </ul>
                    </details>
                )}
            </div>
            {adding && <GoalDialog exercises={exercises} logs={logs} onClose={() => setAdding(false)} onCreated={() => { setAdding(false); void load(); }} />}
        </section>
    );
}

export default GoalsSection;
