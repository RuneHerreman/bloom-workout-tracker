import { apiUnit } from "../../utils/apiUnits.ts";
import { persistedPeek } from "../../utils/persistedPeek.ts";
import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import type { ExerciseType, DistanceUnit } from "../../types.ts";
import type { ExerciseGroup } from "../../assets/js/data/apiShared.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import type { SetMarker } from "../logbook/api.ts";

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
    /** Warm-up, drop set or to failure (strength), recovery or cool-down (cardio), as on a logged set. Null/absent = a working set. */
    marker?: SetMarker | null;
    /** A cardio set's pace (seconds per km, per 100 m for a swim) or heart-rate zone (1 to 5). Null/absent = no target. */
    target?: CardioTarget | null;
}

export interface CardioTarget { kind: "Pace" | "HeartRateZone"; value: number }

/** How suggested weights spread over the sets: one top set and lighter back-offs, or the same RIR on every set. */
export type LoadStyle = "TopSetBackOff" | "SameRir";

export interface TemplateExercise {
    exerciseId: string;
    order: number;
    note?: string | null;
    gear?: string[];
    /** Superset/circuit membership (A1, A2...). Null/absent = a normal exercise. */
    group?: ExerciseGroup | null;
    /** How its weights are suggested; null/absent = the default in Settings. */
    loadStyle?: LoadStyle | null;
    /** How much lighter the back-off sets are, in percent; null/absent = the default in Settings. */
    backOffPercent?: number | null;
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
    forgetSessionPlans();
}

// ── Session plan ──────────────────────────────────────────────────────────────

/** One set of the plan: warm-ups first, then the working sets with the weight to put on the bar. */
export interface SessionPlanSetData {
    order: number;
    /** "WarmUp", "DropSet" or "Failure"; null = a working set. */
    marker: string | null;
    type: ExerciseType;
    reps: number | null;
    /** The reps in reserve to aim for; null on a back-off set (lighter on purpose) and a warm-up. */
    rir: number | null;
    /** In the exercise's weightUnit; on a bodyweight exercise the weight added. Null when Bloom can't say. */
    weight: number | null;
    duration: string | null;
    distance: number | null;
    distanceUnit: string | null;
}

export interface SessionPlanExerciseData {
    exerciseId: string;
    name: string;
    order: number;
    note: string | null;
    gear: string[];
    group: ExerciseGroup | null;
    loadStyle: LoadStyle;
    backOffPercent: number;
    weightUnit: string;
    /** Why some sets have no weight: never logged, or more reps than the formulas go to. */
    missing: string | null;
    repsFactor: number;
    /** How many of your own sets tuned the formula; 0 = the average one. */
    calibrationSets: number;
    sets: SessionPlanSetData[];
    /** What the weights are rounded down to, in weightUnit; null when weights are off. */
    weightStep?: number | null;
    /** The step learned from recent logs; null when they can't say. */
    learnedWeightStep?: number | null;
    /** The step set for this exercise; null = learned, else 2.5 kg / 5 lb. */
    chosenWeightStep?: number | null;
}

export interface SessionAdviceData {
    low: boolean;
    reasons: string[];
    extraRir: number;
    breakDays: number;
}

/** A template as a session on a day, worked out on the server: the program's week, warm-ups and a weight per set. */
export interface GetSessionPlanOutput {
    templateId: string;
    name: string;
    date: string;
    /** Weight suggestions are on: sets carry weights. */
    weights: boolean;
    programWeek: number | null;
    deload: boolean;
    advice: SessionAdviceData | null;
    exercises: SessionPlanExerciseData[];
}

const _plans = new Map<string, Promise<GetSessionPlanOutput>>();

/** The plan for a template on a day (yyyy-MM-dd); kept for offline use, like the templates themselves. */
export function getSessionPlan(templateId: string, date: string): Promise<GetSessionPlanOutput> {
    const key = `${templateId}|${date}`;
    let promise = _plans.get(key);
    if (!promise) {
        promise = remember(offlineCache.withFallback(`session-plan:${key}`,
            () => fetchFromServer<GetSessionPlanOutput>(`templates/${templateId}/plan?date=${date}`, "GET"))
            .catch(e => { _plans.delete(key); throw e; }));
        _plans.set(key, promise);
    }
    return promise;
}

/** The plan already in memory, if any: a sheet shows it at once. */
export function peekSessionPlan(templateId: string, date: string): GetSessionPlanOutput | undefined {
    return peek(_plans.get(`${templateId}|${date}`) ?? null);
}

export interface GetExercisePlanOutput {
    weights: boolean;
    exercise: SessionPlanExerciseData;
}

/** One exercise planned for the session under way (added or swapped in): warm-ups and a weight per set. */
export function getExercisePlan(exerciseId: string, date: string, reps?: number[], rir?: number | null): Promise<GetExercisePlanOutput> {
    const query = new URLSearchParams({ date });
    for (const r of reps ?? []) query.append("reps", String(r));
    if (rir != null) query.set("rir", String(rir));
    return offlineCache.withFallback(`exercise-plan:${exerciseId}|${query}`,
        () => fetchFromServer<GetExercisePlanOutput>(`exercises/${exerciseId}/plan?${query}`, "GET"));
}

/** The step an exercise's suggested weights are rounded to, everywhere; null = learned from your logs. */
export async function setExerciseWeightStep(exerciseId: string, step: number | null): Promise<void> {
    await fetchFromServer<unknown>(`exercises/${exerciseId}/weight-step`, "PUT", { step });
    forgetSessionPlans();
}

/** Drops the plans: a workout, template or setting changed what they'd say. */
export function forgetSessionPlans(): void {
    _plans.clear();
}

export async function getTemplate(templateId: string): Promise<WorkoutTemplate> {
    return fetchFromServer<WorkoutTemplate>(`templates/${templateId}`, "GET");
}

/** The exercises as the API takes them: the editor's new cardio sets say "km". */
const forApi = (exercises: TemplateExercise[]) => exercises.map(e => ({ ...e, sets: e.sets.map(s => ({ ...s, distanceUnit: apiUnit(s.distanceUnit) })) }));

export async function createTemplate(name: string, exercises: TemplateExercise[]): Promise<string> {
    const response = await fetchFromServer<{ workoutTemplateId: string }>("templates", "POST", { name, exercises: forApi(exercises) });
    forgetTemplates();
    return response.workoutTemplateId;
}

export async function updateTemplate(templateId: string, name: string, exercises: TemplateExercise[]): Promise<string> {
    const response = await fetchFromServer<{ workoutTemplateId: string }>(`templates/${templateId}`, "PUT", { name, exercises: forApi(exercises) });
    forgetTemplates();
    return response.workoutTemplateId;
}

export async function deleteTemplate(templateId: string): Promise<void> {
    await fetchFromServer<unknown>(`templates/${templateId}`, "DELETE");
    forgetTemplates();
}
