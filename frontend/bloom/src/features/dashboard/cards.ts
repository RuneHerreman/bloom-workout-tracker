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
    section: SectionKey;
    size: CardSize;
    module?: Module;
}

/** Every dashboard card, in the order the sections show them. */
export const CARDS: CardDef[] = [
    { key: "UpNext", label: t("Today"), section: "training", size: "full" },
    { key: "Workouts", label: t("Workouts"), section: "training", size: "metric" },
    { key: "Volume", label: t("Volume"), section: "training", size: "metric" },
    { key: "WeekStreak", label: t("Week streak"), section: "training", size: "metric" },
    { key: "EstimatedOneRepMax", label: t("Est. 1RM"), section: "training", size: "metric" },
    { key: "Effort", label: t("Effort"), section: "training", size: "metric" },
    { key: "NextRace", label: t("Next race"), section: "training", size: "metric", module: "cardio" },
    { key: "Goals", label: t("Goals"), section: "training", size: "wide", module: "goals" },
    { key: "TechniqueNotes", label: t("Technique notes"), section: "training", size: "wide" },
    { key: "TrainingDays", label: t("Training days"), section: "habits", size: "metric" },
    { key: "FoodLogging", label: t("Food logging"), section: "habits", size: "metric", module: "nutrition" },
    { key: "WeighIns", label: t("Weigh-ins"), section: "habits", size: "metric" },
    { key: "Calories", label: t("Calories"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Protein", label: t("Protein"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Fat", label: t("Fat"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Carbs", label: t("Carbs"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "Expenditure", label: t("Expenditure"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "EnergyBalance", label: t("Energy balance"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "ProteinPerKg", label: t("Protein per kg"), section: "nutrition", size: "metric", module: "nutrition" },
    { key: "WeightTrend", label: t("Weight trend"), section: "body", size: "metric" },
    { key: "Sleep", label: t("Sleep"), section: "body", size: "metric", module: "healthData" },
    { key: "Steps", label: t("Steps"), section: "body", size: "metric", module: "healthData" },
    { key: "RestingHeartRate", label: t("Resting heart rate"), section: "body", size: "metric", module: "healthData" },
    { key: "Hrv", label: "HRV", section: "body", size: "metric", module: "healthData" },
    { key: "YearCalendar", label: t("Last 12 months"), section: "history", size: "full" },
    { key: "RecentWorkouts", label: t("Recent workouts"), section: "history", size: "wide" },
    { key: "KeyLifts", label: t("Key lifts"), section: "history", size: "wide" },
    { key: "TrainingFocus", label: t("Training focus"), section: "history", size: "wide" },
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
