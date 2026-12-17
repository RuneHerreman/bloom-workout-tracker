import type { InsightData, InsightPoint, WorkoutInsightData } from "./api.ts";
import {t} from "../../i18n/index.ts";

// Every sentence about an insight. They are associations in someone's own data: the wording never says that one thing
// brings about the other (insightText.test.ts checks).

interface PredictorText {
    /** Starts the sentence. */
    when: string;
    /** The two sides in the chart: more of it (or the group), and the rest. */
    more: string;
    less: string;
    /** What the sideways axis measures; null for two groups. */
    axis: string | null;
}

const checkIn = (what: string, more: string, less: string): PredictorText => ({
    when: `With each point more ${what} in your check-in`, more, less, axis: `${what[0].toUpperCase()}${what.slice(1)} compared with your usual, in points`,
});

const PREDICTORS: Record<string, (step: number | null) => PredictorText> = {
    HrvVsNormal: step => ({ when: t("With HRV over the week {value}% higher against your normal", { value: num(step ?? 5) }), more: t("HRV higher than usual"), less: t("HRV lower"), axis: t("HRV against your normal, compared with your usual, in %") }),
    RestingHrVsNormal: step => ({ when: t("With resting heart rate over the week {value} bpm higher against your normal", { value: num(step ?? 2) }), more: t("Resting HR higher than usual"), less: t("Resting HR lower"), axis: t("Resting heart rate against your normal, compared with your usual, in bpm") }),
    LaterThanUsual: () => ({ when: "On days you trained later than usual", more: "Later than usual", less: "Other days", axis: null }),
    SleepLastNight: () => ({ when: "With each extra hour of sleep the night before", more: "More sleep than usual", less: "Less sleep", axis: "Sleep compared with your usual, in hours" }),
    SleepThreeNights: () => ({ when: "With each extra hour of sleep a night over three nights", more: "More sleep than usual", less: "Less sleep", axis: "Sleep over three nights compared with your usual, in hours" }),
    CheckInFatigue: () => checkIn("fatigue", "More fatigue than usual", "Less fatigue"),
    CheckInSleepQuality: () => checkIn("sleep quality", "Better sleep than usual", "Worse sleep"),
    CheckInSoreness: () => checkIn("soreness", "More soreness than usual", "Less soreness"),
    CheckInStress: () => checkIn("stress", "More stress than usual", "Less stress"),
    CheckInMood: () => checkIn("good mood", "Better mood than usual", "Worse mood"),
    CarbsDayBefore: step => ({ when: `With ${num(step ?? 50)} g more carbs the day before`, more: "More carbs than usual", less: "Fewer carbs", axis: "Carbs the day before compared with your usual, in grams" }),
    KcalDayBefore: step => ({ when: `With ${num(step ?? 250)} kcal more the day before`, more: "More kcal than usual", less: "Fewer kcal", axis: "Energy the day before compared with your usual, in kcal" }),
    ProteinWeek: step => ({ when: `With ${num(step ?? 0.2)} g per kg more protein a day over the week before`, more: "More protein than usual", less: "Less protein", axis: "Protein over the week before compared with your usual, in g per kg" }),
    DeficitWeek: () => ({ when: "After a week of eating below your expenditure", more: "After a week in a deficit", less: "Other days", axis: null }),
    Temperature: step => ({ when: `With runs that felt ${num(step ?? 5)} °C warmer`, more: "Warmer than usual", less: "Cooler", axis: "How warm it felt compared with your usual, in °C" }),
    TrainingFatigue: step => ({ when: `With training fatigue ${num(step ?? 1)} points higher`, more: "More fatigue than usual", less: "Less fatigue", axis: "Training fatigue compared with your usual" }),
};

const num = (v: number) => v.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const running = (i: InsightData) => i.outcome === "RunningPace";
const unit = (i: InsightData) => (running(i) ? " s/km" : "%");

/** Whether this version of the app has words for it. */
export const knows = (i: InsightData) => i.predictor in PREDICTORS && (running(i) || i.outcome === "Strength" || i.outcome === "Volume");
export const predictorText = (i: InsightData) => PREDICTORS[i.predictor](i.step);

/** "On days with HRV above your normal, your lifts were 4% stronger." */
export function headline(i: InsightData): string {
    const size = `${num(Math.abs(i.effect))}${unit(i)}`;
    const what = running(i)
        ? `you ran ${size} ${i.better ? "faster" : "slower"} at the same heart rate`
        : i.outcome === "Volume"
            ? `your lifts had ${size} ${i.better ? "more" : "less"} volume`
            : `your lifts were ${size} ${i.better ? "stronger" : "weaker"}`;
    return `${predictorText(i).when}, ${what} on average.`;
}

/** "90% interval 2.1 to 5.8% stronger · 60 training days" */
export function evidence(i: InsightData): string {
    const [from, to] = [Math.abs(i.low), Math.abs(i.high)].sort((a, b) => a - b);
    const word = running(i) ? (i.better ? "faster" : "slower")
        : i.outcome === "Volume" ? (i.better ? "more volume" : "less volume") : i.better ? "stronger" : "weaker";
    return `90% interval ${num(from)} to ${num(to)}${unit(i)} ${word} · ${i.days} training days`;
}

export const outcomeAxis = (i: InsightData) =>
    running(i) ? "Pace compared with your trend, in s/km (lower is faster)"
        : `${i.outcome === "Volume" ? "Volume" : "Strength"} compared with your trend, in %`;

/** A day's value: "+2.1%", "−4 s/km". */
export const signedValue = (i: InsightData, v: number) => `${v < 0 ? "−" : "+"}${num(Math.abs(v))}${unit(i)}`;

export const EXPLANATION = "Each dot is one training day, compared with your own trend of the weeks around it, so your progress over time doesn't count. "
    + "Bloom only shows what stands out from chance after everything it looked at.";
export const CAVEAT = "This is an association in your own data. Other things that changed at the same time may explain it.";

export interface GroupStats { label: string; days: number; q1: number; median: number; q3: number }

function quantile(sorted: number[], q: number): number {
    const at = (sorted.length - 1) * q, low = Math.floor(at);
    return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
}

/** In the first group: the predictor is true that day, or above its usual. */
export const inGroup = (i: InsightData, p: InsightPoint) => p.x > (i.step == null ? 0.5 : 0);

/** The two groups of days side by side. */
export function groups(i: InsightData): GroupStats[] {
    const text = predictorText(i);
    return [true, false].map(side => {
        const ys = i.points.filter(p => inGroup(i, p) === side).map(p => p.y).sort((a, b) => a - b);
        return { label: side ? text.more : text.less, days: ys.length, q1: quantile(ys, 0.25), median: quantile(ys, 0.5), q3: quantile(ys, 0.75) };
    }).filter(g => g.days > 0);
}

const HRV: Record<string, string> = { Within: "within", Above: "above", Below: "below" };

/** "Your top Squat set was 2% above your trend (usually within ±3%, based on 9 earlier days). HRV was within your normal range." */
export function workoutNote(w: WorkoutInsightData, lift: string): string {
    const off = num(Math.abs(w.percent));
    const where = off === "0" ? "on your trend" : `${off}% ${w.percent > 0 ? "above" : "below"} your trend`;
    const hrv = w.hrv && HRV[w.hrv] ? ` HRV was ${HRV[w.hrv]} your normal range.` : "";
    return `Your top ${lift} set was ${where} (usually within ±${num(w.spread)}%, based on ${w.days} earlier days).${hrv}`;
}
