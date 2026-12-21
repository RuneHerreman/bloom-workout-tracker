import type { Preferences, PreferencesPatch } from "./types.ts";
import type { PromptFrequency } from "./types.ts";
import {t} from "../../i18n/index.ts";
import { FOOD_REGIONS, regionName } from "./foodRegions.ts";

type Group = Exclude<keyof Preferences, "dashboard">;

/** One switch (or choice) on the settings page. */
export interface SettingDef {
    group: Group;
    key: string;
    label: string;
    /** One short line, only where the label alone doesn't say what it does. */
    hint?: string;
    /** `hour`: an hour of the day (0-23), picked from a list. `choice`: one of `options`. */
    kind: "switch" | "frequency" | "hour" | "choice";
    options?: { value: number | string; label: string }[];
    /**
     * Whether the feature behind it exists yet. Settings for features that aren't built are kept
     * (with their default) but not shown, so the page never has switches that do nothing.
     */
    available: boolean;
}

export const SETTING_GROUPS: { group: Group; title: string; description: string }[] = [
    { group: "modules", title: t("Features"), description: t("Off hides it; your data is kept.") },
    { group: "feedback", title: t("Feedback"), description: t("Tips and notes Bloom adds to your data.") },
    { group: "prompts", title: t("Prompts"), description: t("Questions around a session.") },
    { group: "loggingAids", title: t("Logging aids"), description: t("Shortcuts for logging faster.") },
    { group: "notifications", title: t("Notifications"), description: t("Emails and notices.") },
    { group: "privacy", title: t("Privacy"), description: t("Leaderboard shows your username and monthly totals only.") },
];

export const SETTINGS: SettingDef[] = [
    // Modules
    { group: "modules", key: "cardio", label: t("Cardio & routes"), kind: "switch", available: true },
    { group: "modules", key: "leaderboard", label: t("Leaderboard"), kind: "switch", available: true },
    { group: "modules", key: "programs", label: t("Programs"), kind: "switch", available: true },
    { group: "modules", key: "healthData", label: t("Health data"), kind: "switch", available: true,
      hint: t("Steps, sleep, resting heart rate and HRV.") },
    { group: "modules", key: "nutrition", label: t("Nutrition"), kind: "switch", available: true },
    { group: "modules", key: "trainingScience", label: t("Training science"), kind: "switch", available: true,
      hint: t("Training load, readiness and suggested weights.") },
    { group: "modules", key: "goals", label: t("Goals"), kind: "switch", available: true },
    { group: "modules", key: "progressPhotos", label: t("Progress photos"), kind: "switch", available: false,
      hint: t("Photos and side-by-side comparison.") },

    // Feedback
    { group: "feedback", key: "vo2MaxEstimate", label: t("VO2 max estimate"), kind: "switch", available: true, // gitleaks:allow (a setting name, not a key)
      hint: t("From your best runs, without a watch value. Needs Cardio.") },
    { group: "feedback", key: "sleepTiming", label: t("Sleep timing"), kind: "switch", available: true,
      hint: t("How regular your sleep is, and how far free days drift from workdays. Needs Health data.") },
    { group: "feedback", key: "unusualNights", label: t("Unusual nights"), kind: "switch", available: true,
      hint: t("Says when overnight numbers are far off your normal. Needs Health data.") },
    { group: "feedback", key: "readinessSwaps", label: t("Readiness swaps"), kind: "switch", available: true,
      hint: t("On a low-readiness day with a hard cardio session planned, Bloom suggests an easy one. You decide.") },
    { group: "feedback", key: "peerComparison", label: t("Compare with others"), kind: "switch", available: true,
      hint: t("Fitness, steps and strength against large studies.") },
    { group: "feedback", key: "lastSessionPlaceholders", label: t("Last session as placeholders"), kind: "switch", available: true,
      hint: t("New sets show last time's numbers.") },
    { group: "feedback", key: "insights", label: t("Insights"), kind: "switch", available: true },
    { group: "feedback", key: "predictions", label: t("Predictions"), kind: "switch", available: true,
      hint: t("Race times, lift trends and goal dates.") },
    { group: "feedback", key: "prCelebrations", label: "PR celebrations", kind: "switch", available: true },
    { group: "feedback", key: "readinessCard", label: t("Readiness card"), kind: "switch", available: true },
    { group: "feedback", key: "expenditureEstimate", label: t("Expenditure estimate"), kind: "switch", available: true,
      hint: t("What you burn, from intake and weight trend.") },
    { group: "feedback", key: "energyBalance", label: t("Energy balance"), kind: "switch", available: true,
      hint: t("What you burned and ate, per day and week.") },
    { group: "feedback", key: "weeklyCheckIn", label: t("Weekly check-in"), kind: "switch", available: true,
      hint: t("A weekly suggestion for new targets.") },
    { group: "feedback", key: "nutrientTargets", label: t("Nutrient targets"), kind: "switch", available: true },
    { group: "feedback", key: "trainingDayTargets", label: t("Training-day targets"), kind: "switch", available: true,
      hint: t("More calories on training days.") },
    { group: "feedback", key: "stepAdjustedTargets", label: t("Step-adjusted targets"), kind: "switch", available: true,
      hint: t("More calories on active days. Needs health data and expenditure.") },
    { group: "feedback", key: "substituteHeartRate", label: t("Heart rate from Google Health"), kind: "switch", available: true,
      hint: t("Routes whose own heart rate is missing or unusable use your stored heart rate.") },
    { group: "feedback", key: "fillHeartRateGaps", label: t("Fill heart-rate gaps"), kind: "switch", available: true,
      hint: t("Patches gaps in an activity's own heart rate. Each activity can turn it off.") },
    { group: "feedback", key: "setHeartRate", label: t("Heart rate per set"), kind: "switch", available: true,
      hint: t("Matches the peaks of a recorded workout to its sets.") },
    { group: "feedback", key: "cardioFuel", label: t("Cardio fuel"), kind: "switch", available: true,
      hint: t("Race-day plans and carbs for long sessions. Needs Cardio and Nutrition.") },
    { group: "feedback", key: "foodSuggestions", label: t("Food suggestions"), kind: "switch", available: true,
      hint: t("What's left per meal, and meals that fit it.") },
    { group: "feedback", key: "mealIdeas", label: t("Meal ideas"), kind: "switch", available: true,
      hint: t("Common meals from public eating data among the suggestions.") },
    { group: "feedback", key: "adjustedWeightSuggestions", label: t("Weight suggestions"), kind: "switch", available: true },
    { group: "feedback", key: "templateWeightSuggestions", label: t("Weights on templates"), kind: "switch", available: true,
      hint: t("Each set's suggested weight on the template page.") },
    // Part of Training science: hidden while that module is off (SettingsSection).
    { group: "feedback", key: "recoverySpeed", label: t("Recovery speed"), kind: "choice", available: true,
      options: [{ value: "Faster", label: t("Faster") }, { value: "Normal", label: t("Normal") }, { value: "Slower", label: t("Slower") }],
      hint: t("How soon a trained muscle counts as rested.") },

    // Prompts
    { group: "prompts", key: "sessionRpe", label: t("Session effort (RPE)"), kind: "frequency", available: true },
    { group: "prompts", key: "readinessCheckIn", label: t("Readiness check-in"), kind: "frequency", available: true,
      hint: t("Five quick questions before a session.") },
    { group: "prompts", key: "fuelRating", label: t("Fueling rating"), kind: "switch", available: true,
      hint: t("Asks what you took after an hour or more of cardio. Needs Cardio fuel.") },

    // Logging aids
    { group: "loggingAids", key: "quickLog", label: t("Quick-log"), kind: "switch", available: true,
      hint: t("Type \"bench 3x8 80\" to log.") },
    { group: "loggingAids", key: "trackDistance", label: t("Distance from GPS track"), kind: "switch", available: true,
      hint: t("A track's distance replaces the one you typed.") },
    { group: "loggingAids", key: "voiceInput", label: t("Voice input"), kind: "switch", available: true },
    { group: "loggingAids", key: "recentFoodsFirst", label: t("Recent foods first"), kind: "switch", available: true },
    { group: "loggingAids", key: "describeMeal", label: t("Describe a meal"), kind: "switch", available: true,
      hint: t("Type what you ate to fill the plate.") },
    { group: "loggingAids", key: "detailedNutrients", label: t("Detailed nutrients"), kind: "switch", available: true,
      hint: t("Vitamins and minerals in food forms.") },
    { group: "loggingAids", key: "foodTimelineFrom", label: t("Food timeline starts at"), kind: "hour", available: true },
    { group: "loggingAids", key: "foodTimelineTo", label: t("Food timeline ends at"), kind: "hour", available: true },
    { group: "loggingAids", key: "mealsPerDay", label: t("Meals per day"), kind: "choice", available: true,
      options: [{ value: 0, label: t("Auto") }, ...[2, 3, 4, 5, 6].map(n => ({ value: n, label: String(n) }))],
      hint: t("Used for meals left today.") },
    // Shown under Language as "Location" (LanguageSection), not in the Logging aids list.
    { group: "loggingAids", key: "foodCountry", label: t("Location"), kind: "choice", available: false,
      options: [{ value: "", label: t("Bloom default") }, ...FOOD_REGIONS.map(r => ({ value: r.tag, label: regionName(r.code) }))],
      hint: t("Food search lists products sold here first.") },

    { group: "loggingAids", key: "waterTracking", label: t("Water tracking"), kind: "switch", available: true,
      hint: t("Log plain water as one Water from the food search.") },
    { group: "loggingAids", key: "waterGoalMl", label: t("Water goal"), kind: "choice", available: true,
      options: [1500, 2000, 2500, 3000, 3500].map(ml => ({ value: ml, label: `${ml / 1000} L` })) },
    { group: "loggingAids", key: "loadStyle", label: t("Working sets"), kind: "choice", available: true,
      options: [{ value: "TopSetBackOff", label: t("Top set + back-offs") }, { value: "SameRir", label: t("Same RIR every set") }],
      hint: t("How suggested weights load the sets; an exercise can change it.") },
    { group: "loggingAids", key: "backOffPercent", label: t("Back-off sets"), kind: "choice", available: true,
      options: [5, 8, 10, 12, 15, 20].map(n => ({ value: n, label: `-${n}%` })) },
    { group: "loggingAids", key: "warmUpSets", label: t("Warm-up sets"), kind: "choice", available: true,
      options: [{ value: "Auto", label: t("Auto") }, { value: "TemplateOnly", label: t("Template only") }, { value: "Off", label: t("Off") }],
      hint: t("Auto ramps barbell lifts up from the empty bar.") },

    // Notifications
    { group: "notifications", key: "weeklyRecapEmail", label: t("Weekly recap email"), kind: "switch", available: true, hint: t("Every Monday morning.") },
    { group: "notifications", key: "monthlyRecapEmail", label: t("Monthly recap email"), kind: "switch", available: true, hint: t("On the 1st of each month.") },
    { group: "notifications", key: "yearInReviewEmail", label: t("Year in review email"), kind: "switch", available: true, hint: t("On 1 January, with a link to your year.") },
    { group: "notifications", key: "checkInEmail", label: t("Check-in email"), kind: "switch", available: true },
    { group: "notifications", key: "goalReached", label: t("Goal reached"), kind: "switch", available: true },
    { group: "notifications", key: "connectionProblems", label: t("Connection problems"), kind: "switch", available: true, hint: t("When a connected app needs reconnecting.") },

    // Privacy
    { group: "privacy", key: "showOnLeaderboard", label: t("Show me on the leaderboard"), kind: "switch", available: true },
    { group: "privacy", key: "hideSensitiveNumbers", label: t("Hide sensitive numbers"), kind: "switch", available: true,
      hint: t("Hides weight, body fat and calories on overviews.") },
];

export const FREQUENCIES: { value: PromptFrequency; label: string }[] = [
    { value: "Always", label: t("Always") },
    { value: "TemplateSessionsOnly", label: t("Only for template sessions") },
    { value: "Never", label: t("Never") },
];

/** Whether a setting counts as on (for its hint and the defaults test); an hour or a choice is always on. */
export function isOn(def: SettingDef, value: unknown): boolean {
    return def.kind === "switch" ? value === true : def.kind === "hour" || def.kind === "choice" ? true : value !== "Never";
}

export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function readSetting(prefs: Preferences, def: SettingDef): unknown {
    return (prefs[def.group] as Record<string, unknown>)[def.key];
}

export function patchFor(def: SettingDef, value: unknown): PreferencesPatch {
    return { [def.group]: { [def.key]: value } } as PreferencesPatch;
}
