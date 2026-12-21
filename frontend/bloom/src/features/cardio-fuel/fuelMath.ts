// The numbers behind Cardio fuel (#341). General sports-nutrition guidance, not medical advice.

export type FuelSport = "Running" | "Cycling" | "Triathlon";

export const DEFAULT_GEL_G = 25;
const MIN_LIMIT = 30;
const MAX_LIMIT = 90;

/** Grams of carbs per hour; 0 = water is enough. `limit` is what your stomach takes. */
export const carbRate = (minutes: number, limit: number): number =>
    minutes < 60 ? 0 : minutes < 75 ? 30 : Math.min(minutes <= 150 ? 60 : 90, limit);

/** A fuel rehearsal practises the race: the rate the race itself would get (#352). */
export const rehearsalRate = (race: { minutes: number }, limit: number): number => carbRate(race.minutes, limit);

export interface FuelBlock {
    gramsPerHour: number;
    /** Minutes into this block at which to take a whole gel (or bottle). */
    takeAt: number[];
    /** What those add up to. */
    grams: number;
}

/** Whole units spread from 20 minutes in, none in the last 10. */
export function fuelBlock(minutes: number, gramsPerHour: number, unitG: number = DEFAULT_GEL_G): FuelBlock {
    const units = gramsPerHour > 0 && minutes >= 30 ? Math.max(1, Math.round(gramsPerHour * minutes / 60 / unitG)) : 0;
    const step = units > 1 ? (minutes - 30) / (units - 1) : 0;
    const takeAt = Array.from({ length: units }, (_, i) => Math.round(20 + i * step));
    return { gramsPerHour: Math.round(gramsPerHour), takeAt, grams: units * unitG };
}

/** Nothing while swimming; the total time sets the rate, the run gets two thirds of it. */
export function triathlonBlocks(swim: number, bike: number, run: number, limit: number, unitG?: number) {
    const rate = carbRate(swim + bike + run, limit);
    return { bike: fuelBlock(bike, rate, unitG), run: fuelBlock(run, rate * 2 / 3, unitG) };
}

/** The meals around a race, in grams; without a body weight there are none. */
export const raceMeals = (minutes: number, weightKg: number) => ({
    dayBeforeCarbs: minutes > 90 ? Math.round(8 * weightKg) : null,
    breakfastCarbs: Math.round(2 * weightKg),
    afterCarbs: Math.round(weightKg),
    afterProtein: Math.round(0.3 * weightKg),
});

export interface Intake {
    /** When the session was, ISO. */
    at: string;
    minutes: number;
    grams: number;
    stomach: "Fine" | "Off" | "Bad";
}

/** A new limit worth proposing from the sessions since it was last set, or null. */
export function suggestedLimit(limit: number, since: string | null, intakes: Intake[]): number | null {
    const recent = intakes.filter(i => !since || Date.parse(i.at) > Date.parse(since)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    if (recent[0]?.stomach === "Bad") return limit > MIN_LIMIT ? Math.max(MIN_LIMIT, limit - 10) : null;
    const fine = (i?: Intake) => i?.stomach === "Fine" && i.grams * 60 / i.minutes >= limit;
    return fine(recent[0]) && fine(recent[1]) && limit < MAX_LIMIT ? Math.min(MAX_LIMIT, limit + 10) : null;
}

export interface SugarPlan {
    gramsPerHour: number;
    /** What the whole session needs. */
    totalGrams: number;
    bottles: number;
    /** Grams of table sugar per bottle, evenly split and rounded up to 5. */
    gramsPerBottle: number;
    /** Minutes in at which each bottle is started. */
    bottleStarts: number[];
    /** A few sips every 15 minutes from 0:15, none in the last 10. */
    sipAt: number[];
}

/**
 * Sugar water (table sugar is half glucose, half fructose, fine for 60 to 90 g/h): the strongest mix is the gut limit ÷ 6 %
 * (60 g/h → 10 %), so a bottle holds at most ml × that; when the grams don't fit, add a bottle.
 */
export function sugarPlan(minutes: number, limit: number, bottleMl: number, rate: number = carbRate(minutes, limit)): SugarPlan | null {
    if (rate === 0) return null;
    const totalGrams = Math.round(rate * minutes / 60);
    const capacity = bottleMl * (limit / 6) / 100;
    const bottles = Math.max(1, Math.ceil(totalGrams / capacity));
    return {
        gramsPerHour: rate,
        totalGrams,
        bottles,
        gramsPerBottle: Math.ceil(totalGrams / bottles / 5) * 5,
        bottleStarts: Array.from({ length: bottles }, (_, i) => Math.round(i * minutes / bottles)),
        sipAt: Array.from({ length: Math.max(0, Math.floor((minutes - 10) / 15)) }, (_, i) => 15 * (i + 1)),
    };
}

export interface PlannedUnit { label: string; grams: number }

/** What the plan had you take, one line each, for the check-in: bottles of sugar water, or gels. */
export function plannedUnits(minutes: number, limit: number, bottleMl: number | null, gelG: number): PlannedUnit[] {
    if (bottleMl) {
        const plan = sugarPlan(minutes, limit, bottleMl);
        return plan ? plan.bottleStarts.map((_, i) => ({ label: `bottle:${i + 1}`, grams: plan.gramsPerBottle })) : [];
    }
    return fuelBlock(minutes, carbRate(minutes, limit), gelG).takeAt.map(at => ({ label: `gel:${at}`, grams: gelG }));
}
