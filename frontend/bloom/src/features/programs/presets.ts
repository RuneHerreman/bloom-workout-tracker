import type { ProgramWeekData } from "./types.ts";
import {t} from "../../i18n/index.ts";

const week = (rir: number | null, repsDelta = 0, setDelta = 0, deload = false): ProgramWeekData => ({ rir, repsDelta, setDelta, deload });
const DELOAD = week(4, 0, 0, true);

export interface BlockPreset {
    id: string;
    label: string;
    /** One line on what the block does, shown under the picker. */
    about: string;
    weeks: ProgramWeekData[];
}

/**
 * Starting points, not prescriptions: RIR stepping down towards failure with a lighter week after it is how most
 * block programs run (Jefit, RP, Liftosaur's RPE ramps). Every week can be changed after picking one.
 */
export const PRESETS: BlockPreset[] = [
    {
        id: "hypertrophy", label: t("Hypertrophy"),
        about: t("RIR 3 down to 0, a set more from week 3, then a deload."),
        weeks: [week(3), week(2), week(1, 0, 1), week(0, 0, 1), DELOAD],
    },
    {
        id: "strength", label: t("Strength"),
        about: t("Fewer reps each week at RIR 2 then 1, then a deload. Add weight as the reps drop."),
        weeks: [week(2), week(2, -1), week(1, -2), week(1, -3), DELOAD],
    },
    {
        id: "peak", label: t("Peak"),
        about: t("Two heavy weeks with low reps, then a light week before testing."),
        weeks: [week(1, -3, -1), week(0, -4, -1), DELOAD],
    },
    { id: "blank", label: t("Blank"), about: t("Your templates as they are, every week."), weeks: Array.from({ length: 4 }, () => week(null)) },
];
