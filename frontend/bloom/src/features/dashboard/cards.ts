import type { DashboardCard, DashboardRing } from "../settings/types.ts";
import type { Module } from "../../context/PreferencesContext.tsx";

export type SectionKey = "training" | "habits" | "nutrition" | "body" | "history";

export interface SectionDef {
    key: SectionKey;
    title: string;
    /** Where the section's link goes: the page that has the whole story. */
    to: string;
    link: string;
    module?: Module;
}

export const SECTIONS: SectionDef[] = [
    { key: "training", title: "Training", to: "/logbook", link: "Logbook" },
    { key: "habits", title: "Habits", to: "/review/week", link: "Weekly review" },
    { key: "nutrition", title: "Nutrition", to: "/food", link: "Food", module: "nutrition" },
    { key: "body", title: "Body & recovery", to: "/insights", link: "Insights" },
    // The big ones last, so the glanceable sections come first.
    { key: "history", title: "History & notes", to: "/logbook", link: "Logbook" },
];

/** `metric`: a small card (two side by side on a phone). `wide`: half the grid on desktop, full width on a phone. `full`: the whole row. */
export type CardSize = "metric" | "wide" | "full";

export interface CardDef {
    key: DashboardCard;
    label: string;
    /** One line in the settings sheet. */
    hint: string;
    section: SectionKey;
    size: CardSize;
    module?: Module;
}

/** Every dashboard card, in the order the sections show them. */
export const CARDS: CardDef[] = [
    { key: "UpNext", label: "Today", hint: "Recovery, sleep, steps and the template you're most rested for", section: "training", size: "full" },
    { key: "Workouts", label: "Workouts", hint: "Sessions per week", section: "training", size: "metric" },
    { key: "Volume", label: "Volume", hint: "Weight lifted per week", section: "training", size: "metric" },
    { key: "Records", label: "Records", hint: "New heaviest sets per month", section: "training", size: "metric" },
    { key: "WeekStreak", label: "Week streak", hint: "Weeks in a row at your goal", section: "training", size: "metric" },
    { key: "EstimatedOneRepMax", label: "Est. 1RM", hint: "Your most-trained lift's estimated max", section: "training", size: "metric" },
    { key: "Effort", label: "Effort", hint: "Average reps in reserve per week: lower is harder", section: "training", size: "metric" },
    { key: "Goals", label: "Goals", hint: "What you're working toward", section: "training", size: "wide", module: "goals" },
    { key: "TrainingDays", label: "Training days", hint: "A square per day you trained", section: "habits", size: "metric" },
    { key: "FoodLogging", label: "Food logging", hint: "A square per day with food logged", section: "habits", size: "metric", module: "nutrition" },
    { key: "WeighIns", label: "Weigh-ins", hint: "A square per day you weighed in", section: "habits", size: "metric" },
    { key: "Calories", label: "Calories", hint: "Today against your target", section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Protein", label: "Protein", hint: "Today against your target", section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Fat", label: "Fat", hint: "Today against your target", section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Carbs", label: "Carbs", hint: "Today against your target", section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Expenditure", label: "Expenditure", hint: "What Bloom thinks you burn a day", section: "nutrition", size: "metric", module: "nutrition" },
    { key: "EnergyBalance", label: "Energy balance", hint: "Intake minus expenditure, per week", section: "nutrition", size: "metric", module: "nutrition" },
    { key: "ProteinPerKg", label: "Protein per kg", hint: "Grams per kg of body weight, 7-day average", section: "nutrition", size: "metric", module: "nutrition" },
    { key: "WeightTrend", label: "Weight trend", hint: "The smoothed trend of your weigh-ins", section: "body", size: "metric" },
    { key: "Sleep", label: "Sleep", hint: "Last night and the week", section: "body", size: "metric", module: "healthData" },
    { key: "Steps", label: "Steps", hint: "Today and the last 7 days", section: "body", size: "metric", module: "healthData" },
    { key: "RestingHeartRate", label: "Resting heart rate", hint: "This morning and the week", section: "body", size: "metric", module: "healthData" },
    { key: "Hrv", label: "HRV", hint: "Last night against your 2-week normal", section: "body", size: "metric", module: "healthData" },
    { key: "YearCalendar", label: "Last 12 months", hint: "A square per day: strength, cardio or both", section: "history", size: "full" },
    { key: "TechniqueNotes", label: "Technique notes", hint: "Your own cues, saved as you type", section: "history", size: "wide" },
    { key: "RecentWorkouts", label: "Recent workouts", hint: "Your last sessions", section: "history", size: "wide" },
    { key: "KeyLifts", label: "Key lifts", hint: "Your most-trained lifts over 6 months", section: "history", size: "wide" },
    { key: "TrainingFocus", label: "Training focus", hint: "Sets per muscle per week", section: "history", size: "wide" },
];

export const CARD_BY_KEY = Object.fromEntries(CARDS.map(c => [c.key, c])) as Record<DashboardCard, CardDef>;

export interface RingDef {
    key: DashboardRing;
    label: string;
    module?: Module;
}

export const RINGS: RingDef[] = [
    { key: "Calories", label: "Calories", module: "nutrition" },
    { key: "Training", label: "Training days" },
    { key: "Protein", label: "Protein", module: "nutrition" },
    { key: "Sleep", label: "Sleep", module: "healthData" },
    { key: "Steps", label: "Steps", module: "healthData" },
];

/**
 * The rings to draw: the chosen ones that can show something, a ring without data (no sleep tracked, nutrition
 * off) swapped for the next one that can (protein first), never the same ring twice.
 */
export function ringsToShow(chosen: DashboardRing[], available: (ring: DashboardRing) => boolean): DashboardRing[] {
    const fallback: DashboardRing[] = ["Protein", "Calories", "Training"];
    const out: DashboardRing[] = [];
    for (const ring of chosen) {
        const pick = available(ring) ? ring : fallback.find(f => available(f) && !chosen.includes(f) && !out.includes(f));
        if (pick && !out.includes(pick)) out.push(pick);
    }
    return out;
}
