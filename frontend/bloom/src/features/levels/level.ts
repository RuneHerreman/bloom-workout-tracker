// Where a lift or a run stands: five levels, cut at four values.
import { t } from "../../i18n/index.ts";

/** Lowest first. No "Master": in lifting and running that is an age group. */
export const LEVEL_NAMES = [t("Beginner"), t("Novice"), t("Intermediate"), t("Advanced"), t("Elite")] as const;

export interface Standards {
    /** What Novice, Intermediate, Advanced and Elite start at. */
    cuts: readonly [novice: number, intermediate: number, advanced: number, elite: number];
    /** A time: less is better. */
    lowerIsBetter?: boolean;
}

/** The level a value is in, 0 (Beginner) to 4 (Elite). */
export const levelOf = (value: number, { cuts, lowerIsBetter }: Standards) => cuts.filter(c => (lowerIsBetter ? value <= c : value >= c)).length;

/** How many percent of a group a value is ahead of, from the group's 10th to 90th percentile; null below the 10th, 90 from the 90th on. */
export function aheadOf(value: number, deciles: readonly number[]): number | null {
    if (value < deciles[0]) return null;
    const above = deciles.findIndex(d => value < d);
    if (above < 0) return 90;
    return Math.round(10 * above + (10 * (value - deciles[above - 1])) / (deciles[above] - deciles[above - 1]));
}
