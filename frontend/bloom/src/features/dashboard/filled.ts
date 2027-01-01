import type { DashboardCard } from "../settings/types.ts";

/** What there is to show, whatever the settings say. */
export interface Facts {
    /** A workout was ever logged, and one with sets of weight and reps. */
    trained: boolean;
    lifted: boolean;
    oneRepMax: boolean;
    effort: boolean;
    templates: boolean;
    notes: boolean;
    goals: boolean;
    /** A race still to come. */
    race: boolean;
    /** Food was logged in the last 30 days. */
    fed: boolean;
    targets: boolean;
    weighed: boolean;
    expenditure: boolean;
    balance: boolean;
}

/** The cards that have something in them: the others stay away until they do, so a new account doesn't open on empty tiles. */
export function filledCards(f: Facts): Partial<Record<DashboardCard, boolean>> {
    const eats = f.fed || f.targets;
    return {
        UpNext: f.trained || f.templates,
        Workouts: f.trained, WeekStreak: f.trained, TrainingDays: f.trained, YearCalendar: f.trained, RecentWorkouts: f.trained, TrainingFocus: f.trained,
        Volume: f.lifted, KeyLifts: f.lifted, EstimatedOneRepMax: f.oneRepMax, Effort: f.effort,
        TechniqueNotes: f.trained || f.notes,
        Goals: f.trained || f.goals, NextRace: f.race,
        Calories: eats, Protein: eats, Fat: eats, Carbs: eats,
        FoodLogging: f.fed, ProteinPerKg: f.fed && f.weighed,
        WeighIns: f.weighed, WeightTrend: f.weighed,
        Expenditure: f.expenditure && (f.fed || f.weighed), EnergyBalance: f.balance,
    };
}

/** A new account has nothing yet: the first dashboard then needs no placeholders for cards that won't come. */
export const NOTHING_YET: Facts = {
    trained: false, lifted: false, oneRepMax: false, effort: false, templates: false, notes: false, goals: false, race: false,
    fed: false, targets: false, weighed: false, expenditure: false, balance: false,
};
