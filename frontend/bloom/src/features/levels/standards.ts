// What each level takes, from the bundled tables (tables.ts); nothing leaves the device.
import type { NormSex } from "../../utils/norms.ts";
import type { Standards } from "./level.ts";
import { AGE_GROUPS, MIDDLE, RUN_FROM_AGE, RUN_STANDARDS, SPREAD, WEIGHTS, type Distance, type Lift } from "./tables.ts";

/** The competition lifts, by their id in the exercise catalogue. */
const LIFTS: Record<string, Lift | undefined> = {
    "019d059e-d220-71db-8a1a-ec7569490001": "bench",
    "019d059e-d220-71db-8a1a-ec7569490012": "deadlift",
    "019d059e-d220-71db-8a1a-ec7569490026": "squat",
};

export const hasLiftStandards = (exerciseId: string) => LIFTS[exerciseId] != null;
export const hasRunStandards = (key: string): key is Distance => key in RUN_STANDARDS.Male;

/** Straight between the weights in the table; lighter or heavier than all of them counts as the nearest. */
function middleAt(sex: NormSex, lift: Lift, bodyKg: number) {
    const weights = WEIGHTS[sex], kg = MIDDLE[sex][lift], next = weights.findIndex(w => bodyKg <= w);
    if (next === 0) return kg[0];
    if (next < 0) return kg[kg.length - 1];
    return kg[next - 1] + ((kg[next] - kg[next - 1]) * (bodyKg - weights[next - 1])) / (weights[next] - weights[next - 1]);
}

/** What the 10th to 90th percentile of the people who compete lift (whole kg), for a sex, age and body weight; null under 18. */
export function liftDeciles(exerciseId: string, sex: NormSex, age: number, bodyKg: number): readonly number[] | null {
    const lift = LIFTS[exerciseId], group = AGE_GROUPS.filter(from => age >= from).length - 1;
    if (!lift || group < 0) return null;
    const middle = middleAt(sex, lift, bodyKg);
    return SPREAD[sex][lift][group].map(share => Math.round(middle * share));
}

/** Better than 1 in 10 is Intermediate, half is Advanced, 9 in 10 is Elite. Below that there's no data: Novice is 70% of Intermediate, our own choice. */
export const liftStandards = (deciles: readonly number[]): Standards => ({ cuts: [Math.round(deciles[0] * 0.7), deciles[0], deciles[4], deciles[8]] });

/** World-record level in seconds, for a sex and age; null under 18 and over 100. */
export const runStandard = (key: Distance, sex: NormSex, age: number): number | null => RUN_STANDARDS[sex][key][age - RUN_FROM_AGE] ?? null;

/** The share of world-record speed each level starts at. */
const SHARES = [0.4, 0.5, 0.6, 0.7] as const;
export const runStandards = (record: number): Standards => {
    const [novice, intermediate, advanced, elite] = SHARES.map(share => Math.round(record / share));
    return { cuts: [novice, intermediate, advanced, elite], lowerIsBetter: true };
};
