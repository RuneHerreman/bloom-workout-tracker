import { persistedPeek } from "../../utils/persistedPeek.ts";
import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import type { ExerciseType } from "../../types.ts";
import { mainFirst } from "./muscles.ts";
import { offlineCache } from "../../offline/offlineCache.ts";

export interface CustomExerciseBody {
    name: string;
    description: string;
    type: ExerciseType;
    targetMuscles: string[];
    bodyweightShare?: number | null;
    /** The one or two of `targetMuscles` it mainly works; left out, the first listed. */
    mainMuscles?: string[] | null;
}



export interface Exercise {
    id: string;
    name: string;
    description: string;
    type: ExerciseType;
    /** True for exercises the current user created themselves. */
    isCustom?: boolean;
    /** Bodyweight exercises: the share of body weight it moves (1 = all of it). Null for any other. */
    bodyweightShare?: number | null;
    /** Areas ("Back") or muscles in them ("Lats"), from the muscle tree; the main ones first. */
    targetMuscles: string[];
    /** The one or two of `targetMuscles` it mainly works; the others help. */
    mainMuscles?: string[];
    /** What kind of cardio a cardio exercise is; null for any other, and for cardio like a sport. */
    discipline?: Discipline | null;
}

/** Swim pace is per 100 m, the others per km. */
export type Discipline = "Run" | "Ride" | "Swim" | "Walk" | "Hike" | "Row";

export interface ExerciseFilters {
    name?: string;
    targetMuscleGroups?: string[];
    exerciseTypes?: ExerciseType[];
}

const exerciseStore = persistedPeek<Exercise[]>("exercises");
let _allExercises: Promise<Exercise[]> | null = null;

export function searchExercises(filters?: ExerciseFilters): Promise<Exercise[]> {
    const hasFilters = filters && (
        filters.name ||
        (filters.targetMuscleGroups?.length ?? 0) > 0 ||
        (filters.exerciseTypes?.length ?? 0) > 0
    );

    if (!hasFilters) {
        if (!_allExercises) {
            _allExercises = remember(exerciseStore.track(offlineCache.withFallback("exercises", () => fetchFromServer<Exercise[]>("exercises", "GET")))
                .catch(e => { _allExercises = null; throw e; }));
        }
        return _allExercises;
    }

    const p = new URLSearchParams();
    if (filters?.name) p.set("Name", filters.name);
    filters?.targetMuscleGroups?.forEach(m => p.append("TargetMuscleGroups", m));
    filters?.exerciseTypes?.forEach(t => p.append("ExerciseTypes", t));
    return fetchFromServer<Exercise[]>(`exercises?${p.toString()}`, "GET");
}

export function peekExercises(): Exercise[] | undefined {
    return peek(_allExercises) ?? exerciseStore.read();
}

/** Drops the cached exercise list (e.g. after an import was undone). */
export function forgetExercises(): void {
    _allExercises = null;
}

// ── Custom exercises ──────────────────────────────────────────────────────────

export async function createCustomExercise(body: CustomExerciseBody): Promise<Exercise> {
    const { exerciseId } = await fetchFromServer<{ exerciseId: string }>("exercises", "POST", body);
    _allExercises = null;
    return { id: exerciseId, ...body, ...mainFirst(body.targetMuscles, body.mainMuscles), isCustom: true };
}

export async function updateCustomExercise(exerciseId: string, body: CustomExerciseBody): Promise<Exercise> {
    await fetchFromServer<unknown>(`exercises/${exerciseId}`, "PUT", body);
    _allExercises = null;
    return { id: exerciseId, ...body, ...mainFirst(body.targetMuscles, body.mainMuscles), isCustom: true };
}

export async function deleteCustomExercise(exerciseId: string): Promise<void> {
    await fetchFromServer<unknown>(`exercises/${exerciseId}`, "DELETE");
    _allExercises = null;
}
