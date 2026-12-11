import { Sparkles } from "lucide-react";
import type { Exercise } from "../../exercises/api.ts";
import { getWorkoutInsight } from "../api.ts";
import { workoutNote } from "../insightText.ts";
import { useLoad } from "../metric/useLoad.ts";
import { useInsightsOn } from "../useInsights.ts";
import "../insight-notes.css";

/** How this session's main lift went against its trend (#91); nothing at all with too little to go by. */
function WorkoutNote({ workoutId, exercises }: { workoutId: string; exercises: Record<string, Exercise> }) {
    const on = useInsightsOn();
    const { data } = useLoad(on ? `workout-insight:${workoutId}` : null, () => getWorkoutInsight(workoutId));
    const lift = data && exercises[data.exerciseId]?.name;
    if (!on || !data || !lift) return null;
    return (
        <p className="workout-note"><Sparkles size={16} className="insight-note-icon" aria-hidden /><span>{workoutNote(data, lift)}</span></p>
    );
}

export default WorkoutNote;
