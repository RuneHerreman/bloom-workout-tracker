import type { Preferences, PreferencesPatch } from "../settings/types.ts";
import { t } from "../../i18n/index.ts";

/** What someone can say they want to track when they start. */
export type Track = "strength" | "cardio" | "food" | "health";

export const TRACKS: { value: Track; label: string }[] = [
    { value: "strength", label: t("Strength") },
    { value: "cardio", label: t("Cardio") },
    { value: "food", label: t("Food") },
    { value: "health", label: t("Sleep and health") },
];

/** The areas to switch on and off for these picks; each can be changed later in the settings. */
export function modulesFor(picked: ReadonlySet<Track>): NonNullable<PreferencesPatch["modules"]> {
    const trains = picked.has("strength") || picked.has("cardio");
    return {
        cardio: picked.has("cardio"), nutrition: picked.has("food"), healthData: picked.has("health"),
        programs: trains, trainingScience: trains, leaderboard: trains,
    };
}

/** Whether training is part of what someone uses Bloom for, or only food and health. */
export const trains = (modules: Preferences["modules"]) => modules.cardio || modules.programs;
