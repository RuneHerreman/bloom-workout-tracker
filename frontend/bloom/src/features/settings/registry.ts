import type { Preferences, PreferencesPatch } from "./types.ts";
import type { PromptFrequency } from "./types.ts";

type Group = Exclude<keyof Preferences, "dashboard">;

/** One switch (or choice) on the settings page. */
export interface SettingDef {
    group: Group;
    key: string;
    label: string;
    /** What it does, and what keeps happening behind the scenes when it's off. */
    hint: (on: boolean) => string;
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
    { group: "modules", title: "Features", description: "Turn whole parts of Bloom on or off. Turning one off hides it and stops its background work; your data is kept." },
    { group: "feedback", title: "Feedback", description: "Tips, suggestions and annotations Bloom adds to your data." },
    { group: "prompts", title: "Prompts", description: "Questions Bloom asks around a session." },
    { group: "loggingAids", title: "Logging aids", description: "Shortcuts for logging faster." },
    { group: "notifications", title: "Notifications", description: "Emails and notices Bloom sends you." },
    { group: "privacy", title: "Privacy", description: "The monthly leaderboard shows your username and monthly totals to other Bloom users. Workouts, names and email are never shared." },
];

const off = "Your data is still kept; turning this back on shows it again.";

export const SETTINGS: SettingDef[] = [
    // Modules
    { group: "modules", key: "cardio", label: "Cardio & routes", kind: "switch", available: true,
      hint: on => on ? "Route maps on cardio sets and the Cardio tab in Insights (heatmap, zones)." : `Route maps and the Cardio tab are hidden; you can still log cardio. ${off}` },
    { group: "modules", key: "leaderboard", label: "Leaderboard", kind: "switch", available: true,
      hint: on => on ? "The monthly leaderboard page." : "The leaderboard page is hidden for you. Whether others see you is set under Privacy." },
    { group: "modules", key: "healthData", label: "Health data", kind: "switch", available: true,
      hint: on => on ? "Steps, sleep, resting heart rate and HRV in Insights, and the health data API." : `The Health tab is hidden and the health data API takes nothing in. ${off}` },
    { group: "modules", key: "nutrition", label: "Nutrition", kind: "switch", available: true,
      hint: on => on ? "The Food page: log what you eat against your calorie and macro targets." : `The Food page is hidden. ${off}` },
    { group: "modules", key: "trainingScience", label: "Training science", kind: "switch", available: true,
      hint: on => on ? "Training load in Insights, readiness, the check-in before a session and the weights suggested from it." : `Training load, readiness, its check-in and suggested weights are hidden and not calculated. ${off}` },
    { group: "modules", key: "goals", label: "Goals", kind: "switch", available: true,
      hint: on => on ? "The Goals page and your progress on the dashboard." : `Goals are hidden. ${off}` },
    { group: "modules", key: "progressPhotos", label: "Progress photos", kind: "switch", available: false,
      hint: on => on ? "Progress photos and side-by-side comparison." : `Photos are hidden, not deleted.` },

    // Feedback
    { group: "feedback", key: "lastSessionPlaceholders", label: "Last session as placeholders", kind: "switch", available: true,
      hint: on => on ? "New sets show what you did last time; leave a field empty to use it." : "New sets start empty." },
    { group: "feedback", key: "insights", label: "Insights", kind: "switch", available: true,
      hint: on => on ? "Short notes about what's linked to your performance, once there's enough data." : "No insight notes. Your data is still collected; turning this back on shows insights immediately." },
    { group: "feedback", key: "predictions", label: "Predictions", kind: "switch", available: true,
      hint: on => on ? "Race times, strength trends and goal dates with a realistic range." : "No race times, strength projections or goal dates." },
    { group: "feedback", key: "prCelebrations", label: "PR celebrations", kind: "switch", available: true,
      hint: on => on ? "A badge when you set a personal record." : "PRs are still recorded, just not celebrated." },
    { group: "feedback", key: "readinessCard", label: "Readiness card", kind: "switch", available: true,
      hint: on => on ? "Today's readiness on the dashboard." : "No readiness card; the data is still collected." },
    { group: "feedback", key: "expenditureEstimate", label: "Expenditure estimate", kind: "switch", available: true,
      hint: on => on ? "Bloom works out what you burn from your intake and weight trend." : "No expenditure estimate; your food and weight are still logged." },
    { group: "feedback", key: "weeklyCheckIn", label: "Weekly check-in", kind: "switch", available: true,
      hint: on => on ? "Once a week Bloom suggests new calorie and macro targets for your goal." : "No check-ins; your goal and targets stay as they are." },
    { group: "feedback", key: "nutrientTargets", label: "Nutrient targets", kind: "switch", available: true,
      hint: on => on ? "Vitamins, minerals and the rest get a goal or limit, from reference values or your own." : "The nutrient breakdown shows amounts only; your own targets are kept." },
    { group: "feedback", key: "trainingDayTargets", label: "Training-day targets", kind: "switch", available: true,
      hint: on => on ? "If your goal asks for it, training days get more calories and rest days less." : "Every day shows your average targets; your goal keeps its choice." },
    { group: "feedback", key: "substituteHeartRate", label: "Heart rate from Google Health", kind: "switch", available: true,
      hint: on => on ? "Routes without heart rate borrow it from Google Health (only while Health data is on), marked as such." : "Routes without heart rate stay without it; heart rate already borrowed is kept." },
    { group: "feedback", key: "foodSuggestions", label: "Food suggestions", kind: "switch", available: true,
      hint: on => on ? "The food page says how many meals you probably have left today and what each can hold." : "No meal suggestions on the food page; your food log is untouched." },
    { group: "feedback", key: "adjustedWeightSuggestions", label: "Weight suggestions", kind: "switch", available: true,
      hint: on => on ? "New sets suggest a weight from your recent sets and your target reps, held back when readiness is low or after a break." : "New sets don't suggest a weight; last time's still shows if that's on." },

    // Prompts
    { group: "prompts", key: "sessionRpe", label: "Session effort (RPE)", kind: "frequency", available: true,
      hint: () => "Rate how hard a session was; used for training load." },
    { group: "prompts", key: "readinessCheckIn", label: "Readiness check-in", kind: "frequency", available: true,
      hint: () => "Five quick questions before a session; suggested weights take your answers into account." },

    // Logging aids
    { group: "loggingAids", key: "quickLog", label: "Quick-log", kind: "switch", available: true,
      hint: on => on ? "Type \"bench 3x8 80\" to log an exercise." : "The quick-log field is hidden." },
    { group: "loggingAids", key: "voiceInput", label: "Voice input", kind: "switch", available: true,
      hint: on => on ? "A microphone button next to quick-log, where your browser supports it. Speech is processed by your browser's speech service." : "The microphone button is hidden." },
    { group: "loggingAids", key: "recentFoodsFirst", label: "Recent foods first", kind: "switch", available: true,
      hint: on => on ? "Adding food opens on what you ate lately, with last time's amount." : "Adding food opens on search." },
    { group: "loggingAids", key: "detailedNutrients", label: "Detailed nutrients", kind: "switch", available: true,
      hint: on => on ? "Food forms offer vitamins, minerals and the carb, fat and protein breakdowns." : "Food forms ask for energy and macros only; values already saved stay." },
    { group: "loggingAids", key: "foodTimelineFrom", label: "Food timeline starts at", kind: "hour", available: true,
      hint: () => "The first hour the food log shows. Food eaten earlier still shows in its own hour." },
    { group: "loggingAids", key: "foodTimelineTo", label: "Food timeline ends at", kind: "hour", available: true,
      hint: () => "The last hour the food log shows. Food eaten later still shows in its own hour." },
    { group: "loggingAids", key: "mealsPerDay", label: "Meals per day", kind: "choice", available: true,
      options: [{ value: 0, label: "Auto" }, ...[2, 3, 4, 5, 6].map(n => ({ value: n, label: String(n) }))],
      hint: on => on ? "Meals left today follow the meals you usually log." : "Meals left today use this many meals a day, whatever the log says." },

    // Notifications
    { group: "notifications", key: "weeklyRecapEmail", label: "Weekly recap email", kind: "switch", available: false, hint: () => "Every Monday morning." },
    { group: "notifications", key: "monthlyRecapEmail", label: "Monthly recap email", kind: "switch", available: false, hint: () => "On the 1st of each month." },
    { group: "notifications", key: "yearInReviewEmail", label: "Year in review email", kind: "switch", available: true, hint: () => "On 1 January, with a link to your year." },
    { group: "notifications", key: "checkInEmail", label: "Check-in email", kind: "switch", available: true, hint: () => "When your weekly check-in is ready." },
    { group: "notifications", key: "goalReached", label: "Goal reached", kind: "switch", available: true, hint: () => "A notice on the dashboard when you reach a goal." },
    { group: "notifications", key: "connectionProblems", label: "Connection problems", kind: "switch", available: false, hint: () => "When a connected app needs reconnecting." },

    // Privacy
    { group: "privacy", key: "showOnLeaderboard", label: "Show me on the leaderboard", kind: "switch", available: true,
      hint: on => on ? "Other users can see your standing." : "You're hidden. You still see your own standing, but nobody else does." },
    { group: "privacy", key: "hideSensitiveNumbers", label: "Hide sensitive numbers", kind: "switch", available: true,
      hint: on => on ? "Body weight, body fat and calories are hidden on overview screens. They're still tracked." : "Body weight, body fat and calories are shown." },
];

export const FREQUENCIES: { value: PromptFrequency; label: string }[] = [
    { value: "Always", label: "Always" },
    { value: "TemplateSessionsOnly", label: "Only for template sessions" },
    { value: "Never", label: "Never" },
];

/** Whether a setting counts as on (for its hint and the defaults test); an hour is always on. */
export function isOn(def: SettingDef, value: unknown): boolean {
    return def.kind === "switch" ? value === true : def.kind === "hour" ? true : def.kind === "choice" ? value === 0 : value !== "Never";
}

export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function readSetting(prefs: Preferences, def: SettingDef): unknown {
    return (prefs[def.group] as Record<string, unknown>)[def.key];
}

export function patchFor(def: SettingDef, value: unknown): PreferencesPatch {
    return { [def.group]: { [def.key]: value } } as PreferencesPatch;
}
