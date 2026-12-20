import type { ProgramWeekData } from "./types.ts";
import {t} from "../../i18n/index.ts";

const week = (rir: number | null, repsDelta = 0, setDelta = 0, deload = false, cardioKm: number | null = null): ProgramWeekData => ({ rir, repsDelta, setDelta, deload, cardioKm });
const DELOAD = week(4, 0, 0, true);
/** A race block week: only the cardio volume; a recovery or taper week is a deload. */
const km = (cardioKm: number, recovery = false) => week(recovery ? 4 : null, 0, 0, recovery, cardioKm);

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

/**
 * Race blocks (#352): the cardio volume grows at most 10% a week with a recovery week every third or fourth and a taper
 * at the end. Strength days are optional: put a template on any day. Starting points, like the blocks above.
 */
export const RACE_PRESETS: BlockPreset[] = [
    {
        id: "5k", label: t("5 km"), about: t("8 weeks from 15 km a week to 23.5, a recovery week every fourth, then a taper."),
        weeks: [km(15), km(16.5), km(18), km(12, true), km(19.8), km(21.5), km(23.5), km(12, true)],
    },
    {
        id: "10k", label: t("10 km"), about: t("8 weeks from 20 km a week to 31, a recovery week every fourth, then a taper."),
        weeks: [km(20), km(22), km(24), km(16, true), km(26), km(28.5), km(31), km(18, true)],
    },
    {
        id: "half", label: t("Half marathon"), about: t("12 weeks from 25 km a week to 46, a recovery week every fourth, then a two week taper."),
        weeks: [km(25), km(27.5), km(30), km(20, true), km(33), km(36), km(39.5), km(26, true), km(43), km(46), km(30, true), km(20, true)],
    },
];
