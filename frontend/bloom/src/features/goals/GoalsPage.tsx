import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Button from "../../components/general/ButtonComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { peekExercises, searchExercises, type Exercise } from "../exercises/api.ts";
import { getLogs, peekLogs, type LoggedWorkout } from "../logbook/api.ts";
import { getGoals, type GoalData } from "./api.ts";
import { goalTitle, sortGoals } from "./goalText.ts";
import GoalCard from "./components/GoalCard.tsx";
import GoalDialog from "./components/GoalDialog.tsx";
import GoalNotice from "./components/GoalNotice.tsx";
import "../../assets/css/insights-shared.css";
import "../insights/insights.css";
import "../../assets/css/tools-shared.css";
import "./goals.css";

function GoalsContent() {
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
        <div className="insights-page goals-page">
            <HeaderComponent title="Goals" action={<Button text="New goal" icon={<Plus size={15} />} style="green" onClick={() => setAdding(true)} />} />
            <div className="goals-body">
                {failed && <div className="error-banner" role="alert">Couldn't load your goals.</div>}
                {!goals && !failed && <div role="status" aria-label="Loading goals"><Skeleton height="7rem" radius="var(--widget-border-radius)" /></div>}
                <GoalNotice goals={goals ?? []} titleOf={g => goalTitle(g, nameOf(g))} />
                {goals && open.length === 0 && (
                    <p className="goals-empty">No goals yet. Set one, like squatting 140 kg by June, and see how far along you are and when you get there.</p>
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
        </div>
    );
}

/** Your goals, or a "turned off" page when the module is off. */
function GoalsPage() {
    return useFeature("goals") ? <GoalsContent /> : <ModuleOffPage title="Goals" />;
}

export default GoalsPage;
