import { useState } from "react";
import { Trophy } from "../../../components/icons/index.tsx";
import Card from "../../../components/ui/Card.tsx";
import Button from "../../../components/general/ButtonComponent.tsx";
import { markGoalSeen, type GoalData } from "../api.ts";
import { formatGoalDate } from "../goalText.ts";
import "../goals.css";
import {t} from "../../../i18n/index.ts";

/** How long "Goal reached" stays up: a celebration from months ago only pushes today down. */
const SHOWN_FOR_DAYS = 7;

const recent = (achievedOn: string | null | undefined) =>
    !!achievedOn && Date.now() - new Date(`${achievedOn}T00:00:00`).getTime() < SHOWN_FOR_DAYS * 86_400_000;

/** "Goal reached" (Settings, Notifications): once per goal, for a week after it, until it's dismissed. */
function GoalNotice({ goals, titleOf }: { goals: GoalData[]; titleOf: (g: GoalData) => string }) {
    const [gone, setGone] = useState<string[]>([]);
    const shown = goals.filter(g => g.announce && recent(g.achievedOn) && !gone.includes(g.id));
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
                <p className="goal-notice-title">{t("Goal reached: {value}", { value: titleOf(g) })}</p>
                <p className="goal-notice-text">{t("On {value}", { value: formatGoalDate(g.achievedOn!) })}</p>
            </div>
            <Button text={t("Nice")} style="green" onClick={() => dismiss(g.id)} />
        </Card>
    ));
}

export default GoalNotice;
