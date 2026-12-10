import type { CheckInData, NutritionGoalData } from "../types.ts";
import InfoHint from "../../../components/general/InfoHint.tsx";
import { formatKcal } from "../foodMath.ts";

const GOAL_LABEL: Record<string, string> = { Lose: "losing", Maintain: "maintaining", Gain: "gaining" };

interface CheckInBlockProps {
    goal: NutritionGoalData | null;
    checkIn: CheckInData | null;
    busy: boolean;
    onGoal: () => void;
    onAccept: () => void;
    onEdit: () => void;
    onSkip: () => void;
}

/**
 * The weekly check-in (#111) in the day summary: a nudge to set a goal, when the next check-in is, or this week's
 * suggestion to accept, edit or skip.
 */
function CheckInBlock({ goal, checkIn, busy, onGoal, onAccept, onEdit, onSkip }: CheckInBlockProps) {
    if (!goal) {
        return (
            <div className="food-checkin-line">
                <span className="food-muted">Set a goal and Bloom suggests new targets every week.</span>
                <button type="button" className="food-text-btn food-action-btn" onClick={onGoal}>Set a goal</button>
            </div>
        );
    }
    if (!checkIn) {
        return (
            <div className="food-checkin-line">
                <span className="food-muted">
                    Goal: {GOAL_LABEL[goal.goal] ?? goal.goal}{goal.goal !== "Maintain" ? ` ${goal.ratePct}% a week` : ""}. Next check-in on {goal.checkInDay}.
                </span>
                <button type="button" className="food-text-btn food-action-btn" onClick={onGoal}>Change goal</button>
            </div>
        );
    }

    const daily = goal.trainingShiftPct ? "a day on average" : "a day";
    const change = checkIn.previousKcal === null ? null : checkIn.kcal - checkIn.previousKcal;
    return (
        <section className="food-checkin" aria-labelledby="food-checkin-title">
            <div className="food-checkin-head">
                <h3 id="food-checkin-title" className="food-checkin-title">Weekly check-in</h3>
                <button type="button" className="food-text-btn food-action-btn" onClick={onGoal}>Change goal</button>
            </div>
            <p className="food-checkin-kcal">
                <b>{formatKcal(checkIn.kcal)} kcal</b>
                <span className="food-muted">
                    {change === null ? daily : change === 0 ? `${daily}, no change` : `${daily}, ${change > 0 ? "+" : "−"}${formatKcal(Math.abs(change))} from now`}
                </span>
            </p>
            <p className="food-checkin-macros food-muted">
                {checkIn.proteinG} g protein · {checkIn.carbsG} g carbs · {checkIn.fatG} g fat
            </p>
            <p className="food-checkin-why food-muted">
                From ~{formatKcal(checkIn.expenditureKcal)} kcal burned and your goal of {GOAL_LABEL[goal.goal] ?? goal.goal}
                {goal.goal !== "Maintain" ? ` ${goal.ratePct}% a week` : ""}.
                <InfoHint title="Weekly check-in" label="How the check-in is worked out">
                    Expenditure plus or minus your rate (7,700 kcal per kg), then protein, fat and carbs.
                    A normal week moves at most 150 kcal so one odd week doesn't swing it; after you change your goal it can move further.
                    It never goes under your resting energy × 1.1.
                </InfoHint>
            </p>
            {checkIn.floorApplied && (
                <p className="food-checkin-note">Your goal would go below a safe minimum, so this is the minimum instead.</p>
            )}
            {checkIn.limited && (
                <p className="food-checkin-note">Held to 150 kcal of change this week; it keeps moving at the next check-in.</p>
            )}
            <div className="food-checkin-actions">
                <button type="button" className="food-text-btn" onClick={onSkip} disabled={busy}>Skip</button>
                <button type="button" className="button-component modern" onClick={onEdit} disabled={busy}>Edit</button>
                <button type="button" className="button-component green food-primary" onClick={onAccept} disabled={busy}>Accept</button>
            </div>
        </section>
    );
}

export default CheckInBlock;
