import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { CheckInData, NutritionGoalData } from "../types.ts";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import { GOAL_LABEL, formatKcal } from "../foodMath.ts";
import { getBody, peekBody, type BodyEntry } from "../../body/api.ts";
import { buildSeries } from "../../insights/bodySeries.ts";
import { arrivalDate, formatArrival, weeksToTarget } from "../../tool-pages/macros/macroPlan.ts";
import {t} from "../../../i18n/index.ts";
import { weekdayName } from "../../../i18n/index.ts";

const WEEKDAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const kg = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg`;

/** Your weight trend today, loaded only when there's a target weight to compare it with. */
function useTrendKg(enabled: boolean): number | null {
    const [body, setBody] = useState<BodyEntry[]>(() => peekBody() ?? []);
    useEffect(() => { if (enabled) getBody().then(setBody).catch(() => {}); }, [enabled]);
    return useMemo(() => (enabled ? buildSeries(body, "weight").at(-1)?.trend ?? null : null), [body, enabled]);
}

/**
 * " to 75 kg by 3 Mar" (#193): the target weight and when the trend gets there at the goal's rate, in a straight line
 * like the macro calculator. Without a trend just " to 75 kg"; once there, " 75 kg reached, holding there".
 */
function targetText(goal: NutritionGoalData, trendKg: number | null, today = new Date()): string {
    const target = goal.targetWeightKg;
    if (target == null || goal.goal === "Maintain") return "";
    if (trendKg === null) return t(" to {value}", { value: kg(target) });
    const reached = goal.goal === "Lose" ? trendKg <= target : trendKg >= target;
    if (reached) return t("; {value} reached, holding there", { value: kg(target) });
    const kgPerWeek = (trendKg * (goal.goal === "Lose" ? -goal.ratePct : goal.ratePct)) / 100;
    const weeks = weeksToTarget(trendKg, kgPerWeek, target);
    return weeks === null ? t(" to {value}", { value: kg(target) }) : t(" to {value} by {value2}", { value: kg(target), value2: formatArrival(arrivalDate(today, weeks), today) });
}


interface CheckInBlockProps {
    goal: NutritionGoalData | null;
    checkIn: CheckInData | null;
    busy: boolean;
    onAccept: () => void;
    onEdit: () => void;
    onSkip: () => void;
}

/**
 * The weekly check-in (#111): under the day's totals one line with the goal (or "Set goal"), both opening the macro
 * calculator where the plan is set; when a check-in is due, this week's suggestion to accept, edit or skip.
 */
function CheckInBlock({ goal, checkIn, busy, onAccept, onEdit, onSkip }: CheckInBlockProps) {
    const trendKg = useTrendKg(goal?.targetWeightKg != null && goal.goal !== "Maintain");
    if (!goal) {
        return (
            <div className="food-checkin-line">
                <span className="food-muted">{t("No goal yet")}</span>
                <Link to="/tools/macro-calculator" className="food-text-btn food-action-btn">{t("Set goal")}</Link>
            </div>
        );
    }
    if (!checkIn) {
        return (
            <div className="food-checkin-line">
                <span className="food-muted">
                    {GOAL_LABEL[goal.goal] ?? goal.goal}{goal.goal !== "Maintain" ? t(" {ratePct}% a week", { ratePct: goal.ratePct }) : ""}{t("{value} · check-in {value2}", { value: targetText(goal, trendKg), value2: weekdayName(WEEKDAY_ORDER.indexOf(goal.checkInDay), "short") })}
                </span>
                <Link to="/tools/macro-calculator" className="food-text-btn food-action-btn">{t("Edit goal")}</Link>
            </div>
        );
    }

    const daily = goal.trainingShiftPct ? t("a day on average") : t("a day");
    const change = checkIn.previousKcal === null ? null : checkIn.kcal - checkIn.previousKcal;
    return (
        <section className="food-checkin" aria-labelledby="food-checkin-title">
            <div className="food-checkin-head">
                <h3 id="food-checkin-title" className="food-checkin-title">{t("Weekly check-in")}</h3>
                <Link to="/tools/macro-calculator" className="food-text-btn food-action-btn">{t("Edit goal")}</Link>
            </div>
            <p className="food-checkin-kcal">
                <b>{formatKcal(checkIn.kcal)} kcal</b>
                <span className="food-muted">
                    {change === null ? daily : change === 0 ? t("{daily}, no change", { daily }) : t("{daily}, {change} from now", { daily, change: (change > 0 ? "+" : "−") + formatKcal(Math.abs(change)) })}
                </span>
            </p>
            <p className="food-checkin-macros food-muted">
                {t("{proteinG} g protein · {carbsG} g carbs · {fatG} g fat", { proteinG: checkIn.proteinG, carbsG: checkIn.carbsG, fatG: checkIn.fatG })}
            </p>
            <p className="food-checkin-why food-muted">
                {t("From ~{value} kcal burned and your goal of", { value: formatKcal(checkIn.expenditureKcal) })}{" "}{GOAL_LABEL[goal.goal] ?? goal.goal}
                {goal.goal !== "Maintain" ? t(" {ratePct}% a week", { ratePct: goal.ratePct }) : ""}{targetText(goal, trendKg)}.
                <InfoHint title={t("Weekly check-in")} label={t("How the check-in is worked out")}>
                    {t("Expenditure plus or minus your rate (7,700 kcal per kg), then protein, fat and carbs. A normal week moves at most 150 kcal so one odd week doesn't swing it; after you change your goal it can move further. It never goes under your resting energy × 1.1. Once your trend reaches your target weight, it suggests maintenance.")}
                    <MethodLink to="expenditure" />
                </InfoHint>
            </p>
            {checkIn.floorApplied && (
                <p className="food-checkin-note">{t("Your goal would go below a safe minimum, so this is the minimum instead.")}</p>
            )}
            {checkIn.limited && (
                <p className="food-checkin-note">{t("Held to 150 kcal of change this week; it keeps moving at the next check-in.")}</p>
            )}
            <div className="food-checkin-actions">
                <button type="button" className="food-text-btn" onClick={onSkip} disabled={busy}>{t("Skip")}</button>
                <button type="button" className="button-component modern" onClick={onEdit} disabled={busy}>{t("Edit")}</button>
                <button type="button" className="button-component green food-primary" onClick={onAccept} disabled={busy}>{t("Accept")}</button>
            </div>
        </section>
    );
}

export default CheckInBlock;
