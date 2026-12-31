import type { Preferences, PreferencesPatch } from "./types.ts";
import type { PromptFrequency } from "./types.ts";
import {t} from "../../i18n/index.ts";

type Group = Exclude<keyof Preferences, "dashboard">;

/** One switch (or choice) on the settings page. */
export interface SettingDef {
    group: Group;
    key: string;
    label: string;
    /** One short line, only where the label alone doesn't say what it does. */
    hint?: string;
    /** Settings it does nothing without: while one is off the row hides (same page) or says so (another page), see `sectionsOf`. */
    needs?: string[];
    /** `hour`: an hour of the day (0-23), picked from a list. `choice`: one of `options`. `countries`: several of `FOOD_REGIONS`. */
    kind: "switch" | "frequency" | "hour" | "choice" | "countries";
    options?: { value: number | string; label: string }[];
    /**
     * Whether the feature behind it exists yet. Settings for features that aren't built are kept
     * (with their default) but not shown, so the page never has switches that do nothing.
     */
    available: boolean;
}

export const SETTINGS: SettingDef[] = [
    // Modules
    { group: "modules", key: "cardio", label: t("Cardio & routes"), kind: "switch", available: true },
    { group: "modules", key: "leaderboard", label: t("Leaderboard"), kind: "switch", available: true },
    { group: "modules", key: "programs", label: t("Programs"), kind: "switch", available: true },
    { group: "modules", key: "everydayActivity", label: t("Everyday activity"), kind: "switch", available: true,
      hint: t("Rides and walks that aren't workouts.") },
    { group: "modules", key: "sickDays", label: t("Sick days and injuries"), kind: "switch", available: true,
      hint: t("Left out of your normal and your streaks.") },
    { group: "modules", key: "healthData", label: t("Health data"), kind: "switch", available: true,
      hint: t("Steps, sleep and heart rate.") },
    { group: "modules", key: "nutrition", label: t("Nutrition"), kind: "switch", available: true },
    { group: "modules", key: "trainingScience", label: t("Training science"), kind: "switch", available: true,
      hint: t("Training load, readiness and suggested weights.") },
    { group: "modules", key: "goals", label: t("Goals"), kind: "switch", available: true },
    { group: "modules", key: "progressPhotos", label: t("Progress photos"), kind: "switch", available: false,
      hint: t("Photos and side-by-side comparison.") },

    // Feedback
    { group: "feedback", key: "vo2MaxEstimate", label: t("VO2 max estimate"), kind: "switch", available: true, needs: ["cardio"] }, // gitleaks:allow (a setting name, not a key)
    { group: "feedback", key: "sleepTiming", label: t("Sleep timing"), kind: "switch", available: true, needs: ["healthData"],
      hint: t("How regular your sleep is.") },
    { group: "feedback", key: "unusualNights", label: t("Unusual nights"), kind: "switch", available: true, needs: ["healthData"],
      hint: t("Flags nights far off your normal.") },
    { group: "feedback", key: "lastingChanges", label: t("Lasting changes"), kind: "switch", available: true, needs: ["healthData"],
      hint: t("Marks when a number moved and stayed there.") },
    { group: "feedback", key: "readinessSwaps", label: t("Readiness swaps"), kind: "switch", available: false,
      hint: t("On a low-readiness day with a hard cardio session planned, Bloom suggests an easy one. You decide.") },
    { group: "feedback", key: "peerComparison", label: t("Compare with others"), kind: "switch", available: true,
      hint: t("Your PRs, best times and VO2 max against people of your age and sex.") },
    { group: "feedback", key: "lastSessionPlaceholders", label: t("Last session as placeholders"), kind: "switch", available: true },
    { group: "feedback", key: "insights", label: t("Insights"), kind: "switch", available: true, needs: ["trainingScience"] },
    { group: "feedback", key: "predictions", label: t("Predictions"), kind: "switch", available: true,
      hint: t("Race times, lift trends and goal dates.") },
    { group: "feedback", key: "prCelebrations", label: "PR celebrations", kind: "switch", available: true },
    { group: "feedback", key: "readinessCard", label: t("Readiness card"), kind: "switch", available: true, needs: ["healthData", "trainingScience"] },
    { group: "feedback", key: "expenditureEstimate", label: t("Expenditure estimate"), kind: "switch", available: true },
    { group: "feedback", key: "energyBalance", label: t("Energy balance"), kind: "switch", available: true },
    { group: "feedback", key: "weeklyCheckIn", label: t("Weekly check-in"), kind: "switch", available: true,
      hint: t("Suggests new targets.") },
    { group: "feedback", key: "nutrientTargets", label: t("Nutrient targets"), kind: "switch", available: true },
    { group: "feedback", key: "trainingDayTargets", label: t("Training-day targets"), kind: "switch", available: true,
      hint: t("More calories on training days.") },
    { group: "feedback", key: "stepAdjustedTargets", label: t("Step-adjusted targets"), kind: "switch", available: true, needs: ["healthData", "expenditureEstimate"],
      hint: t("More calories on active days.") },
    { group: "feedback", key: "substituteHeartRate", label: t("Heart rate from Google Health"), kind: "switch", available: true, needs: ["cardio", "healthData"],
      hint: t("For routes without their own.") },
    { group: "feedback", key: "fillHeartRateGaps", label: t("Fill heart-rate gaps"), kind: "switch", available: true, needs: ["cardio", "healthData"] },
    { group: "feedback", key: "setHeartRate", label: t("Heart rate per set"), kind: "switch", available: true, needs: ["healthData"],
      hint: t("From a recorded workout.") },
    { group: "feedback", key: "cardioFuel", label: t("Cardio fuel"), kind: "switch", available: true, needs: ["cardio", "nutrition"],
      hint: t("Carbs for races and long sessions.") },
    { group: "feedback", key: "foodSuggestions", label: t("Food suggestions"), kind: "switch", available: true,
      hint: t("Meals that fit what's left.") },
    { group: "feedback", key: "mealIdeas", label: t("Meal ideas"), kind: "switch", available: true, needs: ["foodSuggestions"] },
    { group: "feedback", key: "adjustedWeightSuggestions", label: t("Weight suggestions"), kind: "switch", available: true, needs: ["trainingScience"] },
    { group: "feedback", key: "templateWeightSuggestions", label: t("Weights on templates"), kind: "switch", available: true, needs: ["trainingScience", "adjustedWeightSuggestions"] },
    { group: "feedback", key: "recoverySpeed", label: t("Recovery speed"), kind: "choice", available: true, needs: ["trainingScience"],
      options: [{ value: "Faster", label: t("Faster") }, { value: "Normal", label: t("Normal") }, { value: "Slower", label: t("Slower") }],
      hint: t("How soon a trained muscle counts as rested.") },

    // Prompts
    { group: "prompts", key: "sessionRpe", label: t("Session effort (RPE)"), kind: "frequency", available: true },
    { group: "prompts", key: "readinessCheckIn", label: t("Readiness check-in"), kind: "frequency", available: true, needs: ["trainingScience"] },
    { group: "prompts", key: "askAboutSickDays", label: t("Ask about sick days"), kind: "switch", available: true, needs: ["healthData", "unusualNights", "sickDays"],
      hint: t("After two unusual nights.") },

    // Logging
    { group: "loggingAids", key: "quickLog", label: t("Quick-log"), kind: "switch", available: true,
      hint: t("Type \"bench 3x8 80\" to log.") },
    { group: "loggingAids", key: "everydayInLogbook", label: t("Show everyday activity in the logbook"), kind: "switch", available: true, needs: ["everydayActivity"] },
    { group: "loggingAids", key: "trackDistance", label: t("Distance from GPS track"), kind: "switch", available: true,
      hint: t("Replaces the one you typed.") },
    { group: "loggingAids", key: "voiceInput", label: t("Voice input"), kind: "switch", available: true },
    { group: "loggingAids", key: "recentFoodsFirst", label: t("Recent foods first"), kind: "switch", available: true },
    { group: "loggingAids", key: "describeMeal", label: t("Describe a meal"), kind: "switch", available: true },
    { group: "loggingAids", key: "detailedNutrients", label: t("Detailed nutrients"), kind: "switch", available: true,
      hint: t("Vitamins and minerals.") },
    { group: "loggingAids", key: "foodTimelineFrom", label: t("Food timeline starts at"), kind: "hour", available: true },
    { group: "loggingAids", key: "foodTimelineTo", label: t("Food timeline ends at"), kind: "hour", available: true },
    { group: "loggingAids", key: "mealsPerDay", label: t("Meals per day"), kind: "choice", available: true,
      options: [{ value: 0, label: t("Auto") }, ...[2, 3, 4, 5, 6].map(n => ({ value: n, label: String(n) }))] },
    { group: "loggingAids", key: "foodCountries", label: t("Products from"), kind: "countries", available: true,
      hint: t("First in the food search.") },
    { group: "loggingAids", key: "waterTracking", label: t("Water tracking"), kind: "switch", available: true },
    { group: "loggingAids", key: "waterGoalMl", label: t("Water goal"), kind: "choice", available: true, needs: ["waterTracking"],
      options: [1500, 2000, 2500, 3000, 3500].map(ml => ({ value: ml, label: `${ml / 1000} L` })) },
    { group: "loggingAids", key: "loadStyle", label: t("Working sets"), kind: "choice", available: true,
      options: [{ value: "TopSetBackOff", label: t("Top set + back-offs") }, { value: "SameRir", label: t("Same RIR every set") }] },
    { group: "loggingAids", key: "backOffPercent", label: t("Back-off sets"), kind: "choice", available: true,
      options: [5, 8, 10, 12, 15, 20].map(n => ({ value: n, label: `-${n}%` })) },
    { group: "loggingAids", key: "warmUpSets", label: t("Warm-up sets"), kind: "choice", available: true,
      options: [{ value: "Auto", label: t("Auto") }, { value: "TemplateOnly", label: t("Template only") }, { value: "Off", label: t("Off") }] },

    // Notifications
    { group: "notifications", key: "weeklyRecapEmail", label: t("Weekly recap email"), kind: "switch", available: true },
    { group: "notifications", key: "monthlyRecapEmail", label: t("Monthly recap email"), kind: "switch", available: true },
    { group: "notifications", key: "yearInReviewEmail", label: t("Year in review email"), kind: "switch", available: true },
    { group: "notifications", key: "checkInEmail", label: t("Check-in email"), kind: "switch", available: true, needs: ["nutrition", "weeklyCheckIn"] },
    { group: "notifications", key: "goalReached", label: t("Goal reached"), kind: "switch", available: true, needs: ["goals"] },
    { group: "notifications", key: "connectionProblems", label: t("Connection problems"), kind: "switch", available: true },

    // Privacy
    { group: "privacy", key: "showOnLeaderboard", label: t("Show me on the leaderboard"), kind: "switch", available: true },
    { group: "privacy", key: "hideSensitiveNumbers", label: t("Hide sensitive numbers"), kind: "switch", available: true,
      hint: t("Weight, body fat and calories.") },
];

export const FREQUENCIES: { value: PromptFrequency; label: string }[] = [
    { value: "Always", label: t("Always") },
    { value: "TemplateSessionsOnly", label: t("Only for template sessions") },
    { value: "Never", label: t("Never") },
];

/** The settings that are off and that this one can't do without. */
export const missingFor = (def: SettingDef, prefs: Preferences): SettingDef[] =>
    (def.needs ?? []).map(key => SETTINGS.find(s => s.key === key)!).filter(s => !isOn(s, readSetting(prefs, s)));

/** Whether a setting counts as on (for its hint and the defaults test); any other choice is always on. */
export function isOn(def: SettingDef, value: unknown): boolean {
    return def.kind === "switch" ? value === true : def.kind === "frequency" ? value !== "Never" : true;
}

export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function readSetting(prefs: Preferences, def: SettingDef): unknown {
    return (prefs[def.group] as Record<string, unknown>)[def.key];
}

export function patchFor(def: SettingDef, value: unknown): PreferencesPatch {
    return { [def.group]: { [def.key]: value } } as PreferencesPatch;
}
