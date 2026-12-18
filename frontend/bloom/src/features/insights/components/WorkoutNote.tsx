import { Lightbulb } from "../../../components/icons/index.tsx";
import type { Exercise } from "../../exercises/api.ts";
import { insightLoad } from "../../logbook/logLoads.ts";
import { workoutNote } from "../insightText.ts";
import { useLoad } from "../metric/useLoad.ts";
import { useInsightsOn } from "../useInsights.ts";
import "../../../components/ui/ui.css";
import "../insight-notes.css";

/** How this session's main lift went against its trend (#91); nothing at all with too little to go by. */
function WorkoutNote({ workoutId, exercises }: { workoutId: string; exercises: Record<string, Exercise> }) {
    const on = useInsightsOn();
    const from = insightLoad(workoutId);
    const { data } = useLoad(on ? from.key : null, from.load);
    const lift = data && exercises[data.exerciseId]?.name;
    if (!on || !data || !lift) return null;
    return (
        <p className="workout-note"><span className="ui-note-icon" aria-hidden><Lightbulb size={16} /></span><span>{workoutNote(data, lift)}</span></p>
    );
}

export default WorkoutNote;
