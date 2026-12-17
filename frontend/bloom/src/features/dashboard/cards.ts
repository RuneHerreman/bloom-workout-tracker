import type { DashboardCard, DashboardRing } from "../settings/types.ts";
import type { Module } from "../../context/PreferencesContext.tsx";
import {t} from "../../i18n/index.ts";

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
    { key: "training", title: t("Training"), to: "/logbook", link: "Logbook" },
    { key: "habits", title: t("Habits"), to: "/review/week", link: t("Weekly review") },
    { key: "nutrition", title: t("Nutrition"), to: "/food", link: "Food", module: "nutrition" },
    { key: "body", title: t("Body & recovery"), to: "/insights", link: "Insights" },
    // The big ones last, so the glanceable sections come first.
    { key: "history", title: t("History"), to: "/logbook", link: "Logbook" },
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
    { key: "UpNext", label: t("Today"), hint: t("Recovery, sleep, steps and the template you're most rested for"), section: "training", size: "full" },
    { key: "Workouts", label: t("Workouts"), hint: t("Sessions per week"), section: "training", size: "metric" },
    { key: "Volume", label: t("Volume"), hint: t("Weight lifted per week"), section: "training", size: "metric" },
    { key: "WeekStreak", label: t("Week streak"), hint: t("Weeks in a row at your goal"), section: "training", size: "metric" },
    { key: "EstimatedOneRepMax", label: t("Est. 1RM"), hint: t("Your most-trained lift's estimated max"), section: "training", size: "metric" },
    { key: "Effort", label: t("Effort"), hint: t("Average reps in reserve per week: lower is harder"), section: "training", size: "metric" },
    { key: "Goals", label: t("Goals"), hint: t("What you're working toward"), section: "training", size: "wide", module: "goals" },
    { key: "TechniqueNotes", label: t("Technique notes"), hint: t("Your own cues, saved as you type"), section: "training", size: "wide" },
    { key: "TrainingDays", label: t("Training days"), hint: t("A square per day you trained"), section: "habits", size: "metric" },
    { key: "FoodLogging", label: t("Food logging"), hint: t("A square per day with food logged"), section: "habits", size: "metric", module: "nutrition" },
    { key: "WeighIns", label: t("Weigh-ins"), hint: t("A square per day you weighed in"), section: "habits", size: "metric" },
    { key: "Calories", label: t("Calories"), hint: t("Today against your target"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Protein", label: t("Protein"), hint: t("Today against your target"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Fat", label: t("Fat"), hint: t("Today against your target"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Carbs", label: t("Carbs"), hint: t("Today against your target"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Expenditure", label: t("Expenditure"), hint: t("What Bloom thinks you burn a day"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "EnergyBalance", label: t("Energy balance"), hint: t("What you burned against what you ate"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "ProteinPerKg", label: t("Protein per kg"), hint: t("Grams per kg of body weight, 7-day average"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "WeightTrend", label: t("Weight trend"), hint: t("The smoothed trend of your weigh-ins"), section: "body", size: "metric" },
    { key: "Sleep", label: t("Sleep"), hint: t("Last night and the week"), section: "body", size: "metric", module: "healthData" },
    { key: "Steps", label: t("Steps"), hint: t("Today and the last 7 days"), section: "body", size: "metric", module: "healthData" },
    { key: "RestingHeartRate", label: t("Resting heart rate"), hint: t("This morning and the week"), section: "body", size: "metric", module: "healthData" },
    { key: "Hrv", label: "HRV", hint: t("Last night against your 2-week normal"), section: "body", size: "metric", module: "healthData" },
    { key: "YearCalendar", label: t("Last 12 months"), hint: t("A square per day: strength, cardio or both"), section: "history", size: "full" },
    { key: "RecentWorkouts", label: t("Recent workouts"), hint: t("Your last sessions"), section: "history", size: "wide" },
    { key: "KeyLifts", label: t("Key lifts"), hint: t("Your most-trained lifts over 6 months"), section: "history", size: "wide" },
    { key: "TrainingFocus", label: t("Training focus"), hint: t("Sets per muscle per week"), section: "history", size: "wide" },
];

export const CARD_BY_KEY = Object.fromEntries(CARDS.map(c => [c.key, c])) as Record<DashboardCard, CardDef>;

export interface RingDef {
    key: DashboardRing;
    label: string;
    module?: Module;
}

export const RINGS: RingDef[] = [
    { key: "Calories", label: t("Calories"), module: "nutrition" },
    { key: "Training", label: t("Training days") },
    { key: "Protein", label: t("Protein"), module: "nutrition" },
    { key: "Sleep", label: t("Sleep"), module: "healthData" },
    { key: "Steps", label: t("Steps"), module: "healthData" },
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
