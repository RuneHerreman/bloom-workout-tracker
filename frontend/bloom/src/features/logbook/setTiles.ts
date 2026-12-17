import type { LoggedSetRef } from "./setPeaks.ts";
import {t} from "../../i18n/index.ts";

export interface HrSet extends LoggedSetRef {
    /** The exercise's name. */
    name: string;
    /** What was lifted, e.g. "60 kg × 4"; may be empty. */
    detail: string;
}

export interface HrTile extends HrSet {
    /** Its number among the exercise's working sets (warm-ups and drop sets don't count): "Set 2". */
    number: number;
    /** How many working sets the exercise has. */
    of: number;
}

/** The sets that get a peak of their own: no warm-ups, no drop sets (they share their set's), each numbered per exercise. */
export function workingTiles(sets: HrSet[]): HrTile[] {
    const work = sets.filter(s => s.marker !== "WarmUp" && s.marker !== "DropSet");
    return work.map(s => {
        const same = work.filter(w => w.exerciseOrder === s.exerciseOrder);
        return { ...s, number: same.indexOf(s) + 1, of: same.length };
    });
}

export const tileLabel = (tile: HrTile) => t("{name} · Set {number}", { name: tile.name, number: tile.number });
