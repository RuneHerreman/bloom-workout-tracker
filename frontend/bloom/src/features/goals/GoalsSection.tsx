import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import Card from "../../components/ui/Card.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { peekExercises, searchExercises, type Exercise } from "../exercises/api.ts";
import { getLogs, peekLogs, type LoggedWorkout } from "../logbook/api.ts";
import { getGoals, type GoalData } from "./api.ts";
import { goalTitle, sortGoals } from "./goalText.ts";
import GoalCard from "./components/GoalCard.tsx";
import GoalDialog from "./components/GoalDialog.tsx";
import GoalNotice from "./components/GoalNotice.tsx";
import "../../assets/css/tools-shared.css";
import "./goals.css";

/** Your goals, as the first section of Insights: progress per goal, open one for its chart and what to do next. */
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
    const open = useMemo(() => sortGoals((goals ?? []).filter(g => g.status !== "Archived")), [goals]);
    const archived = (goals ?? []).filter(g => g.status === "Archived");

    return (
        <section className="dash-section goals-section" aria-labelledby="ins-goals">
            <SectionHeader id="ins-goals" title="Goals"
                actions={<Button variant="soft" size="sm" icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>New goal</Button>} />
            <div className="goals-body">
                {failed && <div className="error-banner" role="alert">Couldn't load your goals.</div>}
                {!goals && !failed && <div role="status" aria-label="Loading goals"><Skeleton height="7rem" radius="var(--widget-border-radius)" /></div>}
                <GoalNotice goals={goals ?? []} titleOf={g => goalTitle(g, nameOf(g))} />
                {goals && open.length === 0 && (
                    <Card><p className="goals-empty">No goals yet. Try "squat 140 kg by June".</p></Card>
                )}
                {open.length > 0 && (
                    <ul className="goal-list">
                        {open.map(g => <GoalCard key={g.id} goal={g} exercise={nameOf(g)} startOpen={open.length === 1} onChanged={load} />)}
                    </ul>
                )}
                {archived.length > 0 && (
                    <details className="goals-archived">
                        <summary>Archived ({archived.length})</summary>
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
