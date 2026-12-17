import type { Preferences, PreferencesPatch } from "./types.ts";
import type { PromptFrequency } from "./types.ts";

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
    options?: { value: number; label: string }[];
    /**
     * Whether the feature behind it exists yet. Settings for features that aren't built are kept
     * (with their default) but not shown, so the page never has switches that do nothing.
     */
    available: boolean;
}

export const SETTING_GROUPS: { group: Group; title: string; description: string }[] = [
    { group: "modules", title: "Features", description: "Off hides it; your data is kept." },
    { group: "feedback", title: "Feedback", description: "Tips and notes Bloom adds to your data." },
    { group: "prompts", title: "Prompts", description: "Questions around a session." },
    { group: "loggingAids", title: "Logging aids", description: "Shortcuts for logging faster." },
    { group: "notifications", title: "Notifications", description: "Emails and notices." },
    { group: "privacy", title: "Privacy", description: "Leaderboard shows your username and monthly totals only." },
];

export const SETTINGS: SettingDef[] = [
    // Modules
    { group: "modules", key: "cardio", label: "Cardio & routes", kind: "switch", available: true },
    { group: "modules", key: "leaderboard", label: "Leaderboard", kind: "switch", available: true },
    { group: "modules", key: "programs", label: "Programs", kind: "switch", available: true },
    { group: "modules", key: "healthData", label: "Health data", kind: "switch", available: true,
      hint: "Steps, sleep, resting heart rate and HRV." },
    { group: "modules", key: "nutrition", label: "Nutrition", kind: "switch", available: true },
    { group: "modules", key: "trainingScience", label: "Training science", kind: "switch", available: true,
      hint: "Training load, readiness and suggested weights." },
    { group: "modules", key: "goals", label: "Goals", kind: "switch", available: true },
    { group: "modules", key: "progressPhotos", label: "Progress photos", kind: "switch", available: false,
      hint: "Photos and side-by-side comparison." },

    // Feedback
    { group: "feedback", key: "vo2MaxEstimate", label: "VO2 max estimate", kind: "switch", available: true, // gitleaks:allow (a setting name, not a key)
      hint: "From your best runs, without a watch value. Needs Cardio." },
    { group: "feedback", key: "lastSessionPlaceholders", label: "Last session as placeholders", kind: "switch", available: true,
      hint: "New sets show last time's numbers." },
    { group: "feedback", key: "insights", label: "Insights", kind: "switch", available: true },
    { group: "feedback", key: "predictions", label: "Predictions", kind: "switch", available: true,
      hint: "Race times, lift trends and goal dates." },
    { group: "feedback", key: "prCelebrations", label: "PR celebrations", kind: "switch", available: true },
    { group: "feedback", key: "readinessCard", label: "Readiness card", kind: "switch", available: true },
    { group: "feedback", key: "expenditureEstimate", label: "Expenditure estimate", kind: "switch", available: true,
      hint: "What you burn, from intake and weight trend." },
    { group: "feedback", key: "weeklyCheckIn", label: "Weekly check-in", kind: "switch", available: true,
      hint: "A weekly suggestion for new targets." },
    { group: "feedback", key: "nutrientTargets", label: "Nutrient targets", kind: "switch", available: true },
    { group: "feedback", key: "trainingDayTargets", label: "Training-day targets", kind: "switch", available: true,
      hint: "More calories on training days." },
    { group: "feedback", key: "stepAdjustedTargets", label: "Step-adjusted targets", kind: "switch", available: true,
      hint: "More calories on active days. Needs health data and expenditure." },
    { group: "feedback", key: "substituteHeartRate", label: "Heart rate from Google Health", kind: "switch", available: true,
      hint: "Routes whose own heart rate is missing or unusable use your stored heart rate." },
    { group: "feedback", key: "fillHeartRateGaps", label: "Fill heart-rate gaps", kind: "switch", available: true,
      hint: "Patches gaps in an activity's own heart rate. Each activity can turn it off." },
    { group: "feedback", key: "setHeartRate", label: "Heart rate per set", kind: "switch", available: true,
      hint: "Matches the peaks of a recorded workout to its sets." },
    { group: "feedback", key: "foodSuggestions", label: "Food suggestions", kind: "switch", available: true,
      hint: "What's left per meal, and meals that fit it." },
    { group: "feedback", key: "mealIdeas", label: "Meal ideas", kind: "switch", available: true,
      hint: "Common meals from public eating data among the suggestions." },
    { group: "feedback", key: "adjustedWeightSuggestions", label: "Weight suggestions", kind: "switch", available: true },

    // Prompts
    { group: "prompts", key: "sessionRpe", label: "Session effort (RPE)", kind: "frequency", available: true },
    { group: "prompts", key: "readinessCheckIn", label: "Readiness check-in", kind: "frequency", available: true,
      hint: "Five quick questions before a session." },

    // Logging aids
    { group: "loggingAids", key: "quickLog", label: "Quick-log", kind: "switch", available: true,
      hint: "Type \"bench 3x8 80\" to log." },
    { group: "loggingAids", key: "trackDistance", label: "Distance from GPS track", kind: "switch", available: true,
      hint: "A track's distance replaces the one you typed." },
    { group: "loggingAids", key: "voiceInput", label: "Voice input", kind: "switch", available: true },
    { group: "loggingAids", key: "recentFoodsFirst", label: "Recent foods first", kind: "switch", available: true },
    { group: "loggingAids", key: "describeMeal", label: "Describe a meal", kind: "switch", available: true,
      hint: "Type what you ate to fill the plate." },
    { group: "loggingAids", key: "detailedNutrients", label: "Detailed nutrients", kind: "switch", available: true,
      hint: "Vitamins and minerals in food forms." },
    { group: "loggingAids", key: "foodTimelineFrom", label: "Food timeline starts at", kind: "hour", available: true },
    { group: "loggingAids", key: "foodTimelineTo", label: "Food timeline ends at", kind: "hour", available: true },
    { group: "loggingAids", key: "mealsPerDay", label: "Meals per day", kind: "choice", available: true,
      options: [{ value: 0, label: "Auto" }, ...[2, 3, 4, 5, 6].map(n => ({ value: n, label: String(n) }))],
      hint: "Used for meals left today." },

    { group: "loggingAids", key: "waterTracking", label: "Water tracking", kind: "switch", available: true,
      hint: "Count what you drink on the food page." },
    { group: "loggingAids", key: "waterGoalMl", label: "Water goal", kind: "choice", available: true,
      options: [1500, 2000, 2500, 3000, 3500].map(ml => ({ value: ml, label: `${ml / 1000} L` })) },

    // Notifications
    { group: "notifications", key: "weeklyRecapEmail", label: "Weekly recap email", kind: "switch", available: false, hint: "Every Monday morning." },
    { group: "notifications", key: "monthlyRecapEmail", label: "Monthly recap email", kind: "switch", available: false, hint: "On the 1st of each month." },
    { group: "notifications", key: "yearInReviewEmail", label: "Year in review email", kind: "switch", available: true, hint: "On 1 January, with a link to your year." },
    { group: "notifications", key: "checkInEmail", label: "Check-in email", kind: "switch", available: true },
    { group: "notifications", key: "goalReached", label: "Goal reached", kind: "switch", available: true },
    { group: "notifications", key: "connectionProblems", label: "Connection problems", kind: "switch", available: false, hint: "When a connected app needs reconnecting." },

    // Privacy
    { group: "privacy", key: "showOnLeaderboard", label: "Show me on the leaderboard", kind: "switch", available: true },
    { group: "privacy", key: "hideSensitiveNumbers", label: "Hide sensitive numbers", kind: "switch", available: true,
      hint: "Hides weight, body fat and calories on overviews." },
];

export const FREQUENCIES: { value: PromptFrequency; label: string }[] = [
    { value: "Always", label: "Always" },
    { value: "TemplateSessionsOnly", label: "Only for template sessions" },
    { value: "Never", label: "Never" },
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
