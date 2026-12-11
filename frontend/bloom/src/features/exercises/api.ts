import { persistedPeek } from "../../utils/persistedPeek.ts";
import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import type { ExerciseType } from "../../types.ts";
import { normalizeMuscles } from "./muscles.ts";
import { offlineCache } from "../../offline/offlineCache.ts";

export interface CustomExerciseBody {
    name: string;
    description: string;
    type: ExerciseType;
    targetMuscles: string[];
    bodyweightShare?: number | null;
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
    /** Areas ("Back") or muscles in them ("Lats"), from the muscle tree; each gets a full working set. */
    targetMuscles: string[];
}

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

export async function getExercise(exerciseId: string): Promise<Exercise> {
    return fetchFromServer<Exercise>(`exercises/${exerciseId}`, "GET");
}

// ── Custom exercises ──────────────────────────────────────────────────────────

export async function createCustomExercise(body: CustomExerciseBody): Promise<Exercise> {
    const { exerciseId } = await fetchFromServer<{ exerciseId: string }>("exercises", "POST", body);
    _allExercises = null;
    return { id: exerciseId, ...body, targetMuscles: normalizeMuscles(body.targetMuscles), isCustom: true };
}

export async function updateCustomExercise(exerciseId: string, body: CustomExerciseBody): Promise<Exercise> {
    await fetchFromServer<unknown>(`exercises/${exerciseId}`, "PUT", body);
    _allExercises = null;
    return { id: exerciseId, ...body, targetMuscles: normalizeMuscles(body.targetMuscles), isCustom: true };
}

export async function deleteCustomExercise(exerciseId: string): Promise<void> {
    await fetchFromServer<unknown>(`exercises/${exerciseId}`, "DELETE");
    _allExercises = null;
}
