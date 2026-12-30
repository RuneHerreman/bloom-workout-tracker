import type { ExerciseMeasure, GetExerciseSeriesOutput } from "../api.ts";
import type { WorkoutKind } from "../../logbook/api.ts";
import { t } from "../../../i18n/index.ts";

/** Kilos and kilometres can't be added up, so there are two totals. `id` is a total's address, where an exercise has its own id. */
export const TOTALS: { id: string; measure: ExerciseMeasure; label: string }[] = [
    { id: "strength", measure: "Strength", label: t("All strength") }, { id: "cardio", measure: "Cardio", label: t("All cardio") },
];

/** Which logs count (`?kind=`): all of them, or only training or everyday activity. */
export type Part = "all" | "training" | "everyday";
export const PARTS: { value: Part; label: string }[] = [{ value: "all", label: t("All") }, { value: "training", label: t("Training") }, { value: "everyday", label: t("Everyday") }];

/** Without everyday logs there is nothing to choose, whatever the address says. */
export const partOf = (params: URLSearchParams, hasEveryday: boolean): Part =>
    (hasEveryday && PARTS.find(x => x.value === params.get("kind"))?.value) || "all";

export const inPart = (kind: WorkoutKind | undefined, part: Part) => part === "all" || (kind === "Everyday") === (part === "everyday");

const STRENGTH_VIEWS = ["volume", "sets", "heaviest", "e1rm"];

/** Opened on a strength view without an exercise (an old link to PRs), while a ride is done most: the lift done most instead. */
export const liftInstead = (id: string | undefined, params: URLSearchParams, data: GetExerciseSeriesOutput | undefined): string | null =>
    !id && data?.measure === "Cardio" && STRENGTH_VIEWS.includes(params.get("show") ?? "")
        ? data.exercises.find(e => e.measure === "Strength")?.exerciseId ?? null : null;
