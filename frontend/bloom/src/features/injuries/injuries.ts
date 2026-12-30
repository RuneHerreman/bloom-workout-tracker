import type { InjuryArea, InjuryData, InjurySide } from "./api.ts";
import type { Exercise } from "../exercises/api.ts";
import { canonicalMuscle, covers } from "../exercises/muscles.ts";
import { similarExercises } from "../exercises/similar.ts";
import { t } from "../../i18n/index.ts";

/** The areas in the order of the body, top to bottom. */
export const INJURY_AREAS: readonly InjuryArea[] = ["Neck", "Shoulder", "Elbow", "Wrist", "Chest", "UpperBack", "LowerBack", "Hip", "Thigh", "Knee", "Calf", "Ankle"];

const NO_SIDES: readonly InjuryArea[] = ["Neck", "Chest", "UpperBack", "LowerBack"];
export const hasSides = (area: InjuryArea) => !NO_SIDES.includes(area);

export function areaName(area: InjuryArea): string {
    switch (area) {
        case "Neck": return t("Neck");
        case "Shoulder": return t("Shoulder");
        case "Elbow": return t("Elbow");
        case "Wrist": return t("Wrist");
        case "Chest": return t("Chest");
        case "UpperBack": return t("Upper back");
        case "LowerBack": return t("Lower back");
        case "Hip": return t("Hip");
        case "Thigh": return t("Thigh");
        case "Knee": return t("Knee");
        case "Calf": return t("Calf");
        case "Ankle": return t("Ankle");
    }
}

export function injuryName({ area, side }: { area: InjuryArea; side: InjurySide | null }): string {
    const name = areaName(area);
    return side === "Left" ? t("{area}, left", { area: name }) : side === "Right" ? t("{area}, right", { area: name }) : name;
}

/** Dates are yyyy-MM-dd, so they compare as text. */
const on = (injury: InjuryData, day: string) => injury.start <= day && (injury.end === null || injury.end >= day);

/** The injuries that day whose list has this exercise. */
export const injuriesOf = (injuries: readonly InjuryData[], exerciseId: string, day: string) =>
    injuries.filter(i => on(i, day) && i.avoid.includes(exerciseId));

/** What is no swap that day: on any injury's list, or in its area and not looked at. */
export const notAsSwap = (injuries: readonly InjuryData[], day: string): Set<string> =>
    new Set(injuries.filter(i => on(i, day)).flatMap(i => [...i.avoid, ...i.notAsSwap]));

/** The muscles an exercise is for; all of them when nobody said which come first. */
const mainOf = (e: Exercise) => (e.mainMuscles?.length ? e.mainMuscles : e.targetMuscles).map(canonicalMuscle);

/** The closest exercise to do instead: one that is for the same muscle, not just any that uses it; null without one. */
export function goodSwap(exercise: Exercise, all: Exercise[], exclude: ReadonlySet<string>, logged: ReadonlyMap<string, number>): Exercise | null {
    const main = mainOf(exercise);
    return similarExercises(exercise, all.filter(e => mainOf(e).some(a => main.some(b => covers(a, b)))), exclude, logged)[0] ?? null;
}

/** The user's own ticks, over what the area suggests. */
export type Ticks = Readonly<Record<string, boolean>>;

/** The exercises an injury's form shows, ticked = avoid. On one that exists, a new suggestion waits unticked: the list is the user's. */
export function tickList(suggested: readonly string[], ticks: Ticks, isNew: boolean): { id: string; ticked: boolean }[] {
    return [...new Set([...Object.keys(ticks), ...suggested])].map(id => ({ id, ticked: ticks[id] ?? isNew }));
}

/** What saving that list keeps: a suggestion nobody touched on an existing injury stays undecided. */
export function ticksToSave(list: readonly { id: string; ticked: boolean }[], ticks: Ticks, isNew: boolean): { avoid: string[]; fine: string[] } {
    return {
        avoid: list.filter(e => e.ticked).map(e => e.id),
        fine: list.filter(e => !e.ticked && (isNew || e.id in ticks)).map(e => e.id),
    };
}
