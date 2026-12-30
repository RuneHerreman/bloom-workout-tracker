import type { DetectableInsight, InsightData, InsightPoint, WorkoutInsightData } from "./api.ts";
import { locale, t } from "../../i18n/index.ts";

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
    when: t("With each point more {what} in your check-in", { what }), more, less, axis: t("{value}{value2} compared with your usual, in points", { value: what[0].toUpperCase(), value2: what.slice(1) }),
});

const PREDICTORS: Record<string, (step: number | null) => PredictorText> = {
    HrvVsNormal: step => ({ when: t("With HRV over the week {value}% higher against your normal", { value: num(step ?? 5) }), more: t("HRV higher than usual"), less: t("HRV lower"), axis: t("HRV against your normal, compared with your usual, in %") }),
    RestingHrVsNormal: step => ({ when: t("With resting heart rate over the week {value} bpm higher against your normal", { value: num(step ?? 2) }), more: t("Resting HR higher than usual"), less: t("Resting HR lower"), axis: t("Resting heart rate against your normal, compared with your usual, in bpm") }),
    SessionReadinessLow: () => ({ when: t("On days Bloom marked your readiness as low"), more: t("Low readiness"), less: t("Other days"), axis: null }),
    LaterThanUsual: () => ({ when: t("On days you trained later than usual"), more: t("Later than usual"), less: t("Other days"), axis: null }),
    SleepLastNight: () => ({ when: t("With each extra hour of sleep the night before"), more: t("More sleep than usual"), less: t("Less sleep"), axis: t("Sleep compared with your usual, in hours") }),
    SleepThreeNights: () => ({ when: t("With each extra hour of sleep a night over three nights"), more: t("More sleep than usual"), less: t("Less sleep"), axis: t("Sleep over three nights compared with your usual, in hours") }),
    CheckInFatigue: () => checkIn(t("fatigue"), t("More fatigue than usual"), t("Less fatigue")),
    CheckInSleepQuality: () => checkIn(t("sleep quality"), t("Better sleep than usual"), t("Worse sleep")),
    CheckInSoreness: () => checkIn(t("soreness"), t("More soreness than usual"), t("Less soreness")),
    CheckInStress: () => checkIn(t("stress"), t("More stress than usual"), t("Less stress")),
    CheckInMood: () => checkIn(t("good mood"), t("Better mood than usual"), t("Worse mood")),
    CarbsDayBefore: step => ({ when: t("With {value} g more carbs the day before", { value: num(step ?? 50) }), more: t("More carbs than usual"), less: t("Fewer carbs"), axis: t("Carbs the day before compared with your usual, in grams") }),
    KcalDayBefore: step => ({ when: t("With {value} kcal more the day before", { value: num(step ?? 250) }), more: t("More kcal than usual"), less: t("Fewer kcal"), axis: t("Energy the day before compared with your usual, in kcal") }),
    ProteinWeek: step => ({ when: t("With {value} g per kg more protein a day over the week before", { value: num(step ?? 0.2) }), more: t("More protein than usual"), less: t("Less protein"), axis: t("Protein over the week before compared with your usual, in g per kg") }),
    DeficitWeek: () => ({ when: t("After a week of eating below your expenditure"), more: t("After a week in a deficit"), less: t("Other days"), axis: null }),
    Temperature: step => ({ when: t("With runs that felt {value} °C warmer", { value: num(step ?? 5) }), more: t("Warmer than usual"), less: t("Cooler"), axis: t("How warm it felt compared with your usual, in °C") }),
    AlcoholDayBefore: step => ({ when: t("With {value} g more alcohol the day before", { value: num(step ?? 10) }), more: t("More alcohol than usual"), less: t("Less alcohol"), axis: t("Alcohol the day before compared with your usual, in grams") }),
    CaffeineAfternoon: step => ({ when: t("With {value} mg more caffeine after 14:00 the day before", { value: num(step ?? 100) }), more: t("More caffeine than usual"), less: t("Less caffeine"), axis: t("Caffeine after 14:00 compared with your usual, in mg") }),
    HoursSinceLastMeal: () => ({ when: t("With each extra hour between your last food entry and falling asleep"), more: t("Longer since your last meal than usual"), less: t("Shorter"), axis: t("Hours from your last food entry to sleep, compared with your usual") }),
    SessionBeforeBed: () => ({ when: t("On days a session ended within 3 hours of falling asleep"), more: t("Session within 3 hours of bed"), less: t("Other days"), axis: null }),
    StepsDayBefore: step => ({ when: t("With {value} more steps the day before", { value: num(step ?? 2000) }), more: t("More steps than usual"), less: t("Fewer steps"), axis: t("Steps the day before compared with your usual") }),
    MovementDayBefore: step => ({ when: t("With {value} more active minutes outside training the day before", { value: num(step ?? 30) }), more: t("More movement than usual"), less: t("Less movement"), axis: t("Active minutes outside training the day before, compared with your usual") }),
    TrainingFatigue: step => ({ when: t("With training fatigue {value} points higher", { value: num(step ?? 1) }), more: t("More fatigue than usual"), less: t("Less fatigue"), axis: t("Training fatigue compared with your usual") }),
};

const num = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 1 });
const running = (i: InsightData) => i.outcome === "RunningPace";
/** A night's HRV, resting heart rate or sleep (#322): the unit is the night, not the training day. */
export const isNight = (i: { outcome: string }) => i.outcome === "NightHrv" || i.outcome === "NightRestingHr" || i.outcome === "NightSleep";
const unit = (i: InsightData) => (running(i) ? " s/km" : "%");

/** Whether this version of the app has words for it. */
export const knows = (i: InsightData) => i.predictor in PREDICTORS && (running(i) || isNight(i) || i.outcome === "Strength" || i.outcome === "Volume");
export const predictorText = (i: InsightData) => PREDICTORS[i.predictor](i.step);

/** "On days with HRV above your normal, your lifts were 4% stronger." */
export function headline(i: InsightData): string {
    const size = `${num(Math.abs(i.effect))}${unit(i)}`;
    const what = isNight(i) ? nightWhat(i, size) : running(i)
        ? t("you ran {size} {value} at the same heart rate", { size, value: i.better ? t("faster") : t("slower") })
        : i.outcome === "Volume"
            ? t("your lifts had {size} {value} volume", { size, value: i.better ? t("more") : t("less") })
            : t("your lifts were {size} {value}", { size, value: i.better ? t("stronger") : t("weaker") });
    return t("{when}, {what} on average.", { when: predictorText(i).when, what });
}

/** "your HRV that night was 8% lower" */
function nightWhat(i: InsightData, size: string): string {
    const up = i.effect > 0;
    if (i.outcome === "NightHrv") return t("your HRV that night was {size} {value}", { size, value: up ? t("higher") : t("lower") });
    if (i.outcome === "NightRestingHr") return t("your resting heart rate that night was {size} {value}", { size, value: up ? t("higher") : t("lower") });
    return t("you slept {size} {value} that night", { size, value: up ? t("longer") : t("shorter") });
}

/** "Early sign" or "Steady": how many weeks in a row it stood out. */
export const standing = (i: InsightData) => (i.steady ? t("Steady") : t("Early sign"));

/** Why it's an early sign or steady, for "How do we know?". */
export const standingText = (i: InsightData) => i.steady
    ? t("Steady: it has stood out every week for {weeks} weeks or more, which chance alone rarely does.", { weeks: i.weeks })
    : t("An early sign: it has stood out {weeks} weeks in a row. After 8 weeks it's steady; until then it's more often a fluke.", { weeks: i.weeks });

/** "It only just passed, so the real size is probably about 40% smaller." Null when it's clear. */
export function tooBigText(i: InsightData): string | null {
    if (i.exaggeration == null) return null;
    if (i.exaggeration >= 3) return t("It only just passed, so the real size is probably much smaller.");
    return t("It only just passed, so the real size is probably about {value}% smaller.", { value: Math.round((1 - 1 / i.exaggeration) * 10) * 10 });
}

/** "Early sign · 90% interval 2.1 to 5.8% stronger · 60 training days" */
export function evidence(i: InsightData): string {
    const [from, to] = [Math.abs(i.low), Math.abs(i.high)].sort((a, b) => a - b);
    if (isNight(i)) {
        const word = i.outcome === "NightSleep" ? (i.effect > 0 ? t("longer") : t("shorter")) : i.effect > 0 ? t("higher") : t("lower");
        return t("{standing} · 90% interval {value} to {value2}{value3} {word} · {days} nights", { standing: standing(i), value: num(from), value2: num(to), value3: unit(i), word, days: i.days });
    }
    const word = running(i) ? (i.better ? t("faster") : t("slower"))
        : i.outcome === "Volume" ? (i.better ? t("more volume") : t("less volume")) : i.better ? t("stronger") : t("weaker");
    return t("{standing} · 90% interval {value} to {value2}{value3} {word} · {days} training days", { standing: standing(i), value: num(from), value2: num(to), value3: unit(i), word, days: i.days });
}

/** "With each extra hour of sleep the night before: about ±4%." */
export function detectableText(d: DetectableInsight): string {
    const size = `±${num(d.effect)}${d.outcome === "RunningPace" ? " s/km" : "%"}`;
    return t("{when}: about {size}", { when: PREDICTORS[d.predictor](d.step).when, size });
}

export const knowsDetectable = (d: DetectableInsight) => d.predictor in PREDICTORS && (d.outcome === "RunningPace" || d.outcome === "Strength" || isNight(d));

export const outcomeAxis = (i: InsightData) =>
    i.outcome === "NightHrv" ? t("HRV compared with your trend, in %")
        : i.outcome === "NightRestingHr" ? t("Resting heart rate compared with your trend, in %")
            : i.outcome === "NightSleep" ? t("Sleep compared with your trend, in %") : running(i) ? t("Pace compared with your trend, in s/km (lower is faster)")
        : i.outcome === "Volume" ? t("Volume compared with your trend, in %") : t("Strength compared with your trend, in %");

/** A day's value: "+2.1%", "−4 s/km". */
export const signedValue = (i: InsightData, v: number) => `${v < 0 ? "−" : "+"}${num(Math.abs(v))}${unit(i)}`;

export const EXPLANATION = t("Each dot is one training day, compared with your own trend of the weeks around it, so your progress over time doesn't count. ")
    + t("Bloom only shows what stands out from chance after everything it looked at.");
export const NIGHT_EXPLANATION = t("Each dot is one night, compared with your own trend of the weeks around it, so slow changes in your HRV, heart rate or sleep don't count. ")
    + t("Bloom only shows what stands out from chance after everything it looked at.");
/** What the dots are, for this insight. */
export const explanation = (i: InsightData) => isNight(i) ? NIGHT_EXPLANATION : EXPLANATION;
export const CAVEAT = t("This is an association in your own data. Other things that changed at the same time may explain it.");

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

const HRV: Record<string, () => string> = {
    Within: () => t(" HRV was within your normal range."), Above: () => t(" HRV was above your normal range."), Below: () => t(" HRV was below your normal range."),
};

/** "Your top Squat set was 2% above your trend (usually within ±3%, based on 9 earlier days). HRV was within your normal range." */
export function workoutNote(w: WorkoutInsightData, lift: string): string {
    const off = num(Math.abs(w.percent));
    const where = off === "0" ? t("on your trend") : w.percent > 0 ? t("{off}% above your trend", { off }) : t("{off}% below your trend", { off });
    const hrv = w.hrv && HRV[w.hrv] ? HRV[w.hrv]() : "";
    return t("Your top {lift} set was {where} (usually within ±{value}%, based on {days} earlier days).{hrv}", { lift, where, value: num(w.spread), days: w.days, hrv });
}
