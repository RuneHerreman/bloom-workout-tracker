import { persistedPeek } from "../../utils/persistedPeek.ts";
import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import type { ExerciseType, DistanceUnit } from "../../types.ts";
import type { ExerciseGroup } from "../../assets/js/data/apiShared.ts";
import { offlineCache } from "../../offline/offlineCache.ts";

export type PlannedSetBody = PlannedSet;

export type TemplateExerciseBody = TemplateExercise;

export interface CreateWorkoutTemplateBody {
    name: string;
    exercises: TemplateExerciseBody[];
}

export interface CreateWorkoutTemplateResponse {
    workoutTemplateId: string;
}

export interface UpdateWorkoutTemplateBody {
    name: string;
    exercises: TemplateExerciseBody[];
}

export interface UpdateWorkoutTemplateResponse {
    workoutTemplateId: string;
}


// ── Response types ────────────────────────────────────────────────────────────

export interface PlannedSet {
    type: ExerciseType;
    order: number;
    reps: number | null;
    duration: string | null;       // TimeSpan string: "HH:mm:ss"
    distance: number | null;
    distanceUnit: DistanceUnit | null;
    /** Reps in reserve to aim for (strength and plyometric). Null/absent = no target. */
    rir?: number | null;
}

export interface TemplateExercise {
    exerciseId: string;
    order: number;
    note?: string | null;
    gear?: string[];
    /** Superset/circuit membership (A1, A2...). Null/absent = a normal exercise. */
    group?: ExerciseGroup | null;
    sets: PlannedSet[];
}

export interface WorkoutTemplate {
    id: string;
    userId: string;
    name: string;
    exercises: TemplateExercise[];
}

// ── API functions ─────────────────────────────────────────────────────────────

const templateStore = persistedPeek<WorkoutTemplate[]>("templates");
let _templatesCache: Promise<WorkoutTemplate[]> | null = null;

export function getTemplates(): Promise<WorkoutTemplate[]> {
    if (!_templatesCache) {
        _templatesCache = remember(templateStore.track(offlineCache.withFallback("templates", () => fetchFromServer<WorkoutTemplate[]>("templates", "GET")))
            .catch(e => { _templatesCache = null; throw e; }));
    }
    return _templatesCache;
}

export function peekTemplates(): WorkoutTemplate[] | undefined {
    return peek(_templatesCache) ?? templateStore.read();
}

/** Drops the cached templates (e.g. after an import was undone). */
export function forgetTemplates(): void {
    _templatesCache = null;
}

export async function getTemplate(templateId: string): Promise<WorkoutTemplate> {
    return fetchFromServer<WorkoutTemplate>(`templates/${templateId}`, "GET");
}

export async function createTemplate(name: string, exercises: TemplateExercise[]): Promise<string> {
    const response = await fetchFromServer<{ workoutTemplateId: string }>("templates", "POST", { name, exercises });
    _templatesCache = null;
    return response.workoutTemplateId;
}

export async function updateTemplate(templateId: string, name: string, exercises: TemplateExercise[]): Promise<string> {
    const response = await fetchFromServer<{ workoutTemplateId: string }>(`templates/${templateId}`, "PUT", { name, exercises });
    _templatesCache = null;
    return response.workoutTemplateId;
}

export async function deleteTemplate(templateId: string): Promise<void> {
    await fetchFromServer<unknown>(`templates/${templateId}`, "DELETE");
    _templatesCache = null;
}
