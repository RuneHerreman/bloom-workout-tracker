import { Activity, Bike, Dumbbell, Run, Swim, Walk, type Icon } from "../../components/icons/index.tsx";
import {t} from "../../i18n/index.ts";

/** The kinds of activity a source reports, as the inbox and its rules name them. */
export const CATEGORIES: readonly { value: string; label: string }[] = [
    { value: "running", label: t("Running") },
    { value: "cycling", label: t("Cycling") },
    { value: "walking", label: t("Walking") },
    { value: "swimming", label: t("Swimming") },
    { value: "strength", label: t("Strength") },
    { value: "other", label: t("Other") },
];
export const categoryLabel = (category: string) => CATEGORIES.find(c => c.value === category)?.label ?? category;

const ICONS: Record<string, Icon> = { running: Run, cycling: Bike, walking: Walk, swimming: Swim, strength: Dumbbell };
export const categoryIcon = (category: string): Icon => ICONS[category] ?? Activity;

const SOURCE_LABELS: Record<string, string> = { "google-health": "Google Health", strava: "Strava", "intervals-icu": "intervals.icu" };
export const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;
