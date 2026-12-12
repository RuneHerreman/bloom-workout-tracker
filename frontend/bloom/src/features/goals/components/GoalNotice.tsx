import { useState } from "react";
import { Trophy } from "lucide-react";
import Card from "../../../components/ui/Card.tsx";
import Button from "../../../components/general/ButtonComponent.tsx";
import { markGoalSeen, type GoalData } from "../api.ts";
import { formatGoalDate } from "../goalText.ts";
import "../goals.css";

/** "Goal reached" (Settings, Notifications): once per goal, until it's dismissed. */
function GoalNotice({ goals, titleOf }: { goals: GoalData[]; titleOf: (g: GoalData) => string }) {
    const [gone, setGone] = useState<string[]>([]);
    const shown = goals.filter(g => g.announce && !gone.includes(g.id));
    if (shown.length === 0) return null;

    function dismiss(id: string) {
        setGone(ids => [...ids, id]);
        // If this fails it shows again next time, which is fine.
        markGoalSeen(id).catch(() => null);
    }

    return shown.map(g => (
        <Card key={g.id} className="goal-notice" role="status">
            <Trophy size={20} aria-hidden />
            <div>
                <p className="goal-notice-title">Goal reached: {titleOf(g)}</p>
                <p className="goal-notice-text">On {formatGoalDate(g.achievedOn!)}</p>
            </div>
            <Button text="Nice" style="green" onClick={() => dismiss(g.id)} />
        </Card>
    ));
}

export default GoalNotice;
