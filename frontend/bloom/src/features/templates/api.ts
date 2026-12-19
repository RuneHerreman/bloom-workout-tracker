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
    forgetUpNext();
}

// ── Up next ───────────────────────────────────────────────────────────────────

/** A muscle in the suggested template; `sets` are fractional (½ where it only helps). */
export interface UpNextMuscle {
    muscle: string;
    sets: number;
    /** When it's rested after the last session that trained it (UTC); null when no recent one did. */
    restedAt: string | null;
}

/** The template to do next, worked out on the server (#300), the same answer the assistant gets. */
export interface UpNextData {
    templateId: string;
    name: string;
    exercises: number;
    lastDone: string | null;
    ready: boolean;
    /** Not ready: when its recovering muscles are rested again. */
    readyAt: string | null;
    rested: UpNextMuscle[];
    recovering: UpNextMuscle[];
}

/** Null when Training science is off or no template has exercises. */
export interface GetUpNextOutput {
    next: UpNextData | null;
}

/** Rest moves on by the hour: an answer older than this is asked again (the last one still shows meanwhile). */
const UP_NEXT_FRESH_MS = 10 * 60_000;
const upNextStore = persistedPeek<GetUpNextOutput>("up-next");
let _upNextCache: { at: number; promise: Promise<GetUpNextOutput> } | null = null;

export function getUpNext(): Promise<GetUpNextOutput> {
    if (!_upNextCache || Date.now() - _upNextCache.at > UP_NEXT_FRESH_MS) {
        const promise = remember(upNextStore.track(offlineCache.withFallback("up-next", () => fetchFromServer<GetUpNextOutput>("templates/up-next", "GET")))
            .catch(e => { _upNextCache = null; throw e; }));
        _upNextCache = { at: Date.now(), promise };
    }
    return _upNextCache.promise;
}

/** The last answer, in memory or from the last visit: the Today card shows it at once (and offline). */
export function peekUpNext(): GetUpNextOutput | undefined {
    return peek(_upNextCache?.promise ?? null) ?? upNextStore.read();
}

/** Drops the cached answer: a workout or template changed. */
export function forgetUpNext(): void {
    _upNextCache = null;
}

export async function getTemplate(templateId: string): Promise<WorkoutTemplate> {
    return fetchFromServer<WorkoutTemplate>(`templates/${templateId}`, "GET");
}

export async function createTemplate(name: string, exercises: TemplateExercise[]): Promise<string> {
    const response = await fetchFromServer<{ workoutTemplateId: string }>("templates", "POST", { name, exercises });
    forgetTemplates();
    return response.workoutTemplateId;
}

export async function updateTemplate(templateId: string, name: string, exercises: TemplateExercise[]): Promise<string> {
    const response = await fetchFromServer<{ workoutTemplateId: string }>(`templates/${templateId}`, "PUT", { name, exercises });
    forgetTemplates();
    return response.workoutTemplateId;
}

export async function deleteTemplate(templateId: string): Promise<void> {
    await fetchFromServer<unknown>(`templates/${templateId}`, "DELETE");
    forgetTemplates();
}
