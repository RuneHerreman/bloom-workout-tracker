import type { Preferences } from "./types.ts";
import { Bell, Dumbbell, Globe, HeartPulse, Lightbulb, Lock, Route, Utensils, type Icon } from "../../components/icons/index.tsx";
import { isOn, readSetting, SETTINGS, type SettingDef } from "./registry.ts";
import {t} from "../../i18n/index.ts";

export type SubjectId = "general" | "training" | "cardio" | "food" | "health" | "insights" | "notifications" | "privacy";

/** One page of settings about the same thing. The groups in the registry are how the API stores them, not how people look for them. */
export interface Subject {
    id: SubjectId;
    label: string;
    /** What's in it, under its name in the list. */
    hint?: string;
    icon: Icon;
    /** The switch the whole subject hangs on: while it's off, nothing else shows. */
    main?: string;
    /** The setting keys, in order: first those without a heading, then a group per heading, all in one card. */
    sections: { title?: string; keys: string[] }[];
}

export const SUBJECTS: Subject[] = [
    // Drawn by GeneralSettings: most of it is kept on this device.
    { id: "general", label: t("General"), hint: t("Language, time zone, display size"), icon: Globe, sections: [] },
    { id: "training", label: t("Training"), hint: t("Logging, programs, weights"), icon: Dumbbell, sections: [
        { keys: ["programs", "quickLog", "voiceInput", "lastSessionPlaceholders", "sessionRpe", "prCelebrations"] },
        { title: t("Suggested weights"), keys: ["adjustedWeightSuggestions", "templateWeightSuggestions", "loadStyle", "backOffPercent", "warmUpSets"] },
    ] },
    { id: "cardio", label: t("Cardio and everyday"), hint: t("Routes, heart rate, rides and walks"), icon: Route, sections: [
        { keys: ["cardio", "trackDistance", "vo2MaxEstimate", "everydayActivity", "everydayInLogbook"] },
        { title: t("Heart rate"), keys: ["substituteHeartRate", "fillHeartRateGaps", "setHeartRate"] },
    ] },
    { id: "food", label: t("Food"), hint: t("Logging, targets, water"), icon: Utensils, main: "nutrition", sections: [
        { keys: ["nutrition"] },
        { title: t("Logging"), keys: ["recentFoodsFirst", "foodCountries", "describeMeal", "detailedNutrients", "foodTimelineFrom", "foodTimelineTo", "mealsPerDay"] },
        { title: t("Targets"), keys: ["weeklyCheckIn", "trainingDayTargets", "stepAdjustedTargets", "nutrientTargets", "expenditureEstimate", "energyBalance"] },
        { title: t("Suggestions"), keys: ["foodSuggestions", "mealIdeas", "cardioFuel"] },
        { title: t("Water"), keys: ["waterTracking", "waterGoalMl"] },
    ] },
    { id: "health", label: t("Health and recovery"), hint: t("Sleep, readiness"), icon: HeartPulse, sections: [
        { keys: ["healthData", "sleepTiming", "unusualNights", "lastingChanges"] },
        { title: t("Recovery"), keys: ["readinessCard", "readinessCheckIn", "recoverySpeed"] },
        { title: t("Being sick"), keys: ["sickDays", "askAboutSickDays"] },
    ] },
    { id: "insights", label: t("Insights and goals"), hint: t("Tips, predictions"), icon: Lightbulb, sections: [
        { keys: ["trainingScience", "insights", "predictions", "goals", "peerComparison"] },
    ] },
    { id: "notifications", label: t("Notifications"), icon: Bell, sections: [
        { keys: ["weeklyRecapEmail", "monthlyRecapEmail", "yearInReviewEmail", "checkInEmail", "goalReached", "connectionProblems"] },
    ] },
    { id: "privacy", label: t("Privacy"), hint: t("Leaderboard, sensitive numbers"), icon: Lock, sections: [
        { keys: ["leaderboard", "showOnLeaderboard", "hideSensitiveNumbers"] },
    ] },
];

const PREFERENCES = "/profile/preferences";
const byKey = (key: string) => SETTINGS.find(s => s.key === key);
const subjectOf = (key: string) => SUBJECTS.find(s => s.sections.some(x => x.keys.includes(key)));

export const subjectPath = (id: SubjectId) => `${PREFERENCES}/${id}`;
/** The page a setting is on, for "Turn it on" links. */
export function settingPath(key: string): string {
    const subject = subjectOf(key);
    return subject ? subjectPath(subject.id) : PREFERENCES;
}

/**
 * The groups of a subject with the settings that can do something now. What a setting needs and stands on the same page hides
 * it while off; what it needs from another page only makes its row say so (`missingFor`).
 */
export function sectionsOf(subject: Subject, prefs: Preferences): { title?: string; defs: SettingDef[] }[] {
    const on = (key: string) => { const def = byKey(key); return !def || isOn(def, readSetting(prefs, def)); };
    const shows = (def: SettingDef) => def.available
        && (!subject.main || def.key === subject.main || on(subject.main))
        && (def.needs ?? []).every(key => subjectOf(key) !== subject || on(key));
    return subject.sections
        .map(s => ({ title: s.title, defs: s.keys.map(byKey).filter(d => d !== undefined).filter(shows) }))
        .filter(s => s.defs.length > 0);
}
