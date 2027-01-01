// Puts the energy formulas together into one daily target: resting energy
// (Katch-McArdle with a body fat reading, Mifflin-St Jeor otherwise), times
// activity, plus or minus the chosen rate, then protein, fat and carbs.

import {
    activityFactor, bmrKatch, bmrMifflin, calorieTarget, macroTargets, roundTo,
    type ActivityKey, type Goal, type MacroTargets, type Sex,
} from "../../../utils/bodyMath.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

export const RATES: Record<Goal, number[]> = {
    lose: [0.25, 0.5, 0.75, 1],
    maintain: [0],
    gain: [0.1, 0.25, 0.5],
};
export const DEFAULT_RATE: Record<Goal, number> = { lose: 0.5, maintain: 0, gain: 0.25 };

/** Protein options in g per kg of body weight. */
export const PROTEIN_OPTIONS = [1.4, 1.6, 1.8, 2.0, 2.2, 2.4];

export interface MacroInputs {
    weightKg: number;
    heightCm: number;
    age: number;
    sex: Sex | null;
    /** A body fat reading, or null to use Mifflin-St Jeor. */
    bodyFatPct: number | null;
    activity: ActivityKey;
    goal: Goal;
    /** % of body weight per week, always positive; the goal gives the direction. */
    ratePct: number;
    proteinPerKg: number;
    /** What Bloom measured you burn, from your food log and weight; leave it out to work it out from activity. */
    measuredKcal?: number | null;
}

export interface MacroPlan {
    formula: "katch" | "mifflin";
    bmr: number;
    /** Maintenance, rounded to 10 kcal. */
    maintenance: number;
    kcal: number;
    /** Planned change per week in kg (negative when losing). */
    kgPerWeek: number;
    /** The rate would have gone under the floor; kcal is the floor instead. */
    capped: boolean;
    macros: MacroTargets;
}

/** The plan, or null when a needed value is missing (sex, without a body fat reading). */
export function macroPlan(i: MacroInputs): MacroPlan | null {
    if (!(i.weightKg > 0) || !(i.heightCm > 0) || !(i.age > 0)) return null;
    const useKatch = i.bodyFatPct !== null && i.bodyFatPct > 0;
    if (!useKatch && !i.sex) return null;

    const bmr = useKatch
        ? bmrKatch({ weightKg: i.weightKg, bodyFatPct: i.bodyFatPct! })
        : bmrMifflin({ weightKg: i.weightKg, heightCm: i.heightCm, age: i.age, sex: i.sex! });
    const tdee = i.measuredKcal ?? bmr * activityFactor(i.activity);
    const signed = i.goal === "lose" ? -i.ratePct : i.goal === "gain" ? i.ratePct : 0;
    const target = calorieTarget({ tdee, bmr, weightKg: i.weightKg, ratePctPerWeek: signed });
    const macros = macroTargets({ kcal: target.kcal, weightKg: i.weightKg, goal: i.goal, proteinPerKg: i.proteinPerKg });

    return {
        formula: useKatch ? "katch" : "mifflin",
        bmr,
        maintenance: roundTo(tdee, 10),
        kcal: target.kcal,
        kgPerWeek: (i.weightKg * signed) / 100,
        capped: target.capped,
        macros,
    };
}

/** Where the macro calculator remembers your goal, rate and protein on this device. */
export const MACRO_STORE = "bloom.macros";

/** The goal last picked in the macro calculator, so the weekly check-in can start from it; null when there's none. */
export function savedMacroGoal(): { goal: Goal; rate: number; protein: number | null } | null {
    try {
        const s = JSON.parse(localStorage.getItem(MACRO_STORE) ?? "null") as { goal?: unknown; rate?: unknown; protein?: unknown } | null;
        if (!s || (s.goal !== "lose" && s.goal !== "maintain" && s.goal !== "gain")) return null;
        const goal = s.goal;
        const rate = typeof s.rate === "number" && RATES[goal].includes(s.rate) ? s.rate : DEFAULT_RATE[goal];
        const protein = typeof s.protein === "number" && PROTEIN_OPTIONS.includes(s.protein) ? s.protein : null;
        return { goal, rate, protein };
    } catch {
        return null;
    }
}

/** The range a target weight may take, as the API allows it. */
export const TARGET_MIN_KG = 30;
export const TARGET_MAX_KG = 300;

/**
 * Whole weeks from `startKg` to `targetKg` at `kgPerWeek` (#193), going in a straight line like the plan chart:
 * 0 when you're already there, null when the rate is 0 or the target lies the other way.
 */
export function weeksToTarget(startKg: number, kgPerWeek: number, targetKg: number): number | null {
    const gap = targetKg - startKg;
    if (Math.abs(gap) < 0.05) return 0;
    if (kgPerWeek === 0 || Math.sign(gap) !== Math.sign(kgPerWeek)) return null;
    return gap / kgPerWeek;
}

/** The day you'd arrive: `weeks` from `from` (a local date), rounded up to a whole day. */
export function arrivalDate(from: Date, weeks: number): Date {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    d.setDate(d.getDate() + Math.ceil(weeks * 7 - 1e-6));
    return d;
}

/** The % of body weight a week that reaches `targetKg` in `days`; null when there's no time for it. */
export const rateForDays = (startKg: number, targetKg: number, days: number): number | null =>
    days > 0 && startKg > 0 ? (Math.abs(targetKg - startKg) / (days / 7) / startKg) * 100 : null;

/** The fewest days the goal's fastest rate needs for it. */
export const fewestDays = (goal: Goal, startKg: number, targetKg: number): number =>
    Math.ceil((Math.abs(targetKg - startKg) / ((startKg * Math.max(...RATES[goal])) / 100)) * 7 - 1e-6);

export interface DayKinds { training: { kcal: number; carbsG: number }; rest: { kcal: number; carbsG: number } }

/** A rest day keeps at least this share of the average. */
const MIN_REST_SHARE = 0.75;

/** More on training days, less on rest days, the same over the week (mirrors the server's TrainingSplit); null without both kinds. */
export function dayKinds(kcal: number, carbsG: number, shiftPct: number, trainingDays: number): DayKinds | null {
    if (shiftPct <= 0 || trainingDays <= 0 || trainingDays >= 7) return null;
    const rest = 7 - trainingDays;
    const shift = Math.min(shiftPct / 100, ((1 - MIN_REST_SHARE) * rest) / trainingDays);
    const day = (k: number) => ({ kcal: Math.round(k), carbsG: Math.max(0, carbsG + Math.round((Math.round(k) - kcal) / 4)) });
    return { training: day(kcal * (1 + shift)), rest: day(kcal * (1 - (shift * trainingDays) / rest)) };
}

/** "3 Mar", or "3 Mar 2028" when it isn't this year. */
export function formatArrival(date: Date, now = new Date()): string {
    return date.toLocaleDateString(locale(), {
        day: "numeric", month: "short", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    });
}

/** What's wrong with a target for this goal and weight, or null when it fits. */
export function targetProblem(goal: Goal, weightKg: number | null, targetKg: number): string | null {
    if (targetKg < TARGET_MIN_KG || targetKg > TARGET_MAX_KG) return t("A target is {TARGET_MIN_KG} to {TARGET_MAX_KG} kg.", { TARGET_MIN_KG, TARGET_MAX_KG });
    if (weightKg !== null && goal === "lose" && targetKg >= weightKg) return t("Pick a weight under your current one to lose.");
    if (weightKg !== null && goal === "gain" && targetKg <= weightKg) return t("Pick a weight above your current one to gain.");
    return null;
}
