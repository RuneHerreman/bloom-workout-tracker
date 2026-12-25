
import {t} from "../i18n/index.ts";

// Bodyweight exercises: the weight you log is what's added to (+) or taken off (-) your body weight. The total load
// (share x body weight + that) is what strength is measured by; the server sends it along as a set's `loadKg`.

const LBS_TO_KG = 0.45359237;

interface LoadedSet { weight: number | null; weightUnit: string | null; loadKg?: number | null }
interface WeighIn { date: string; weightKg: number }

const trim = (n: number) => String(Number(n.toFixed(2)));

/** What was logged, in kg: for a bodyweight exercise only the added or assisted part. */
export const loggedKg = (s: LoadedSet) =>
    s.weight == null ? 0 : (s.weightUnit ?? "kg").toLowerCase() === "lbs" ? s.weight * LBS_TO_KG : s.weight;

/** What the set moved, in kg. Every volume, record and estimate goes by this. */
export const totalKg = (s: LoadedSet) => Math.max(0, s.loadKg ?? loggedKg(s));

/** The most an exercise was done with: the heaviest total, and the most weight logged (added or assisted on a bodyweight exercise). */
export interface Heaviest { totalKg: number; loggedKg: number }

export const heaviestOf = (sets: LoadedSet[]): Heaviest | null => sets.length === 0 ? null
    : { totalKg: Math.max(...sets.map(totalKg)), loggedKg: Math.max(...sets.map(loggedKg)) };

export const bothBest = (a: Heaviest, b: Heaviest): Heaviest =>
    ({ totalKg: Math.max(a.totalKg, b.totalKg), loggedKg: Math.max(a.loggedKg, b.loggedKg) });

/** A weight record. On a bodyweight exercise it takes more on the belt too: weighing more alone isn't one (as HeaviestLift on the server). */
export const beatsHeaviest = (now: Heaviest, before: Heaviest) => now.totalKg > before.totalKg && now.loggedKg > before.loggedKg;

/** Body weight on a day (yyyy-MM-dd): the last weigh-in up to then, else the first one after, else the profile's. */
export function bodyWeightOn(weighIns: readonly WeighIn[], day: string, profileKg: number | null): number | null {
    let before: WeighIn | null = null, after: WeighIn | null = null;
    for (const w of weighIns) {
        if (w.date <= day) { if (!before || w.date > before.date) before = w; }
        else if (!after || w.date < after.date) after = w;
    }
    return (before ?? after)?.weightKg ?? profileKg;
}

/** Works out the total load of sets that aren't saved yet (or were just edited). */
export function withLoads<S extends LoadedSet & { type: string }, E extends { exerciseId: string; sets: S[] }>(
    exercises: E[], info: Record<string, { bodyweightShare?: number | null }>, bodyKg: number | null,
): E[] {
    return exercises.map(ex => {
        const share = info[ex.exerciseId]?.bodyweightShare;
        if (!share || bodyKg == null) return ex;
        return { ...ex, sets: ex.sets.map(s => s.type === "Cardio" ? s : { ...s, loadKg: Math.max(0, share * bodyKg + loggedKg(s)) }) };
    });
}

/** Why a set can't be saved, or null: assistance has to leave something to lift. */
export function assistanceProblem(s: LoadedSet, share: number, bodyKg: number): string | null {
    if (share * bodyKg + loggedKg(s) > 0) return null;
    return t("{value} {value2} of assistance leaves nothing to lift: this exercise moves {value3} kg of your {value4} kg.", { value: trim(Math.abs(s.weight ?? 0)), value2: (s.weightUnit ?? "kg").toLowerCase(), value3: trim(share * bodyKg), value4: trim(bodyKg) });
}

/** "BW", "BW + 10 kg", "BW − 20 kg". */
export function bodyweightLabel(weight: number | null, unit: string | null): string {
    if (!weight) return "BW";
    return `BW ${weight > 0 ? "+" : "−"} ${trim(Math.abs(weight))} ${(unit ?? "kg").toLowerCase()}`;
}
