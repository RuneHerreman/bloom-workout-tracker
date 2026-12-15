import { persistedPeek } from "../../utils/persistedPeek.ts";
import { forgetBody } from "../body/api.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import { API_BASE_URL, fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import { newId } from "../../utils/id.ts";
import { forgetExercises } from "../exercises/api.ts";
import { forgetTemplates } from "../templates/api.ts";
import type { ExerciseType, WeightUnit, DistanceUnit } from "../../types.ts";
import type { ExerciseGroup } from "../../assets/js/data/apiShared.ts";
import { forgetSeries } from "../insights/api.ts";

export interface MonthlyVolumeResponse {
    year: number;
    month: number;
    maxWeight: number;
    weightUnit: string;
}

export interface ExercisePrResponse {
    exerciseId: string;
    exerciseName: string;
    exerciseType: string;
    targetMuscles: string[];
    weight: number;
    weightUnit: string;
}

export interface ExerciseVolumeResponse {
    exerciseId: string;
    exerciseName: string;
    exerciseType: string;
    targetMuscles: string[];
    monthlyVolume: MonthlyVolumeResponse[];
}

export interface LoggedSet {
    type: string;
    order: number;
    duration: string | null;
    distance: number | null;
    distanceUnit: DistanceUnit | null;
    reps: number | null;
    /** On a bodyweight exercise: what was added (+) or assisted (-). */
    weight: number | null;
    weightUnit: string | null;
    rir: number | null;
    /** From the server, bodyweight exercises only: the total load (body weight included). Never sent back. */
    loadKg?: number | null;
    /** Set type marker — warm-up, drop set, failure. Null/absent for a regular working set. */
    marker?: SetMarker | null;
    /**
     * Client-only: what you did last time, shown as greyed placeholders while logging.
     * An empty field takes this value when the log is saved; never sent to the server.
     */
    hint?: SetHint | null;
}

export interface SetHint {
    reps?: number | null;
    weight?: number | null;
    duration?: string | null;
    distance?: number | null;
    /** Reps in reserve to aim for: the template's, or a suggestion's (#89). */
    rir?: number | null;
}

export type SetMarker = "WarmUp" | "DropSet" | "Failure";

export type LoggedSetBody = LoggedSet;

export interface LoggedExercise {
    exerciseId: string;
    order: number;
    gpxData: string | null;
    note?: string | null;
    gear?: string[];
    /** Null/absent = a normal exercise. */
    group?: ExerciseGroup | null;
    sets: LoggedSet[];
    /** Client-only: the cached copy drops the GPX itself but remembers there was one. */
    hasRoute?: boolean;
}

/** The log has a GPS route on one of its exercises (also for a cached log whose GPX was left out). */
export const logHasRoute = (l: LoggedWorkout) => l.exercises.some(e => !!e.gpxData || !!e.hasRoute);

export interface LoggedExerciseBody {
    exerciseId: string;
    order: number;
    sets: LoggedSetBody[];
    gpxData?: string | null;
    note?: string | null;
    gear?: string[];
    group?: ExerciseGroup | null;
}

export interface LoggedWorkout {
    id: string;
    userId: string;
    loggedAt: string;
    name: string;
    note: string | null;
    /** Foster CR-10, 0-10. Null (or absent on old drafts) = not rated, never 0. */
    sessionRpe?: number | null;
    exercises: LoggedExercise[];
    /** The activity source that brought it in ("google-health", "strava"); null or absent when it was logged in Bloom. */
    source?: string | null;
    /** The device recording linked to it (merged from the inbox); its heart rate comes from `getWorkoutHeartRate`. */
    recording?: WorkoutRecording | null;
    /** Client-only, drafts: what suggested weights take into account this session; never sent to the server. */
    advice?: SessionAdvice | null;
    /** The template the session started from: a swap can change it too, and a program counts it as done. */
    templateId?: string;
}

export interface SessionAdvice {
    /** Readiness is low: suggested weights hold at last time's. */
    low: boolean;
    reasons: string[];
    /** Back after a break: this many more reps in reserve, 0 when not. */
    extraRir: number;
    breakDays: number;
}

export interface CreateLoggedWorkoutBody {
    name: string;
    exercises: LoggedExerciseBody[];
    note?: string | null;
    loggedAt?: string | null;
    sessionRpe?: number | null;
    /** Made up by the client; a retry with the same one returns the workout it already created. */
    clientId?: string | null;
    /** The template the session was started from. */
    templateId?: string | null;
}

export interface CreateLoggedWorkoutResponse {
    loggedWorkoutId: string;
}

export interface UpdateLoggedWorkoutBody {
    name: string;
    loggedAt: string;
    exercises: LoggedExerciseBody[];
    note?: string | null;
    sessionRpe?: number | null;
}

export interface UpdateLoggedWorkoutResponse {
    loggedWorkoutId: string;
}



// ── Filter types ──────────────────────────────────────────────────────────────

export interface ExerciseFilters {
    name?: string;
    targetMuscleGroups?: string[];
    exerciseTypes?: ExerciseType[];
}

export interface VolumeFilters extends ExerciseFilters {
    fromYear?: number;
    fromMonth?: number;
    toYear?: number;
    toMonth?: number;
}

// ── Set factory functions ─────────────────────────────────────────────────────

export function createCardioSet(
    order: number,
    duration: string,
    distance: number,
    distanceUnit: DistanceUnit
): LoggedSet {
    return {
        type: "Cardio", order, duration, distance, distanceUnit,
        reps: null, weight: null, weightUnit: null, rir: null,
    };
}

export function createStrengthSet(
    order: number,
    reps: number,
    weight: number,
    weightUnit: WeightUnit,
    rir: number
): LoggedSet {
    return {
        type: "Strength", order, reps, weight, weightUnit, rir,
        duration: null, distance: null, distanceUnit: null,
    };
}

export function createPlyometricSet(
    order: number,
    reps: number,
    weight: number,
    weightUnit: WeightUnit,
    rir: number
): LoggedSet {
    return {
        type: "Plyometric", order, reps, weight, weightUnit, rir,
        duration: null, distance: null, distanceUnit: null,
    };
}

// ── GPX encoding ─────────────────────────────────────────────────────────────
// GPX XML is gzip-compressed then base64-encoded before sending. This reduces
// a typical 5 MB GPX file to ~50 KB on the wire and prevents EF Core OOM when
// it serializes the jsonb column.
// Detection: gzip magic bytes 0x1F 0x8B at the start of the decoded buffer.
// Fallback: plain base64 (previous format) and raw XML (oldest rows) both work.

async function gzipToBase64(data: Uint8Array): Promise<string> {
    const cs = new CompressionStream("gzip");
    const writer = cs.writable.getWriter();
    writer.write(data.buffer as ArrayBuffer);
    writer.close();
    const chunks: Uint8Array[] = [];
    const reader = cs.readable.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
    }
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    let binary = "";
    out.forEach(b => binary += String.fromCharCode(b));
    return btoa(binary);
}

async function gunzipFromBase64(b64: string): Promise<Uint8Array> {
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const ds = new DecompressionStream("gzip");
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const chunks: Uint8Array[] = [];
    const reader = ds.readable.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
    }
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return out;
}

async function encodeGpx(xml: string): Promise<string> {
    return gzipToBase64(new TextEncoder().encode(xml));
}

async function decodeGpx(stored: string): Promise<string> {
    if (!stored || stored.trimStart().startsWith("<")) return stored; // legacy raw XML
    const binary = atob(stored);
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        // gzip-compressed
        return new TextDecoder().decode(await gunzipFromBase64(stored));
    }
    // legacy plain base64
    return new TextDecoder().decode(bytes);
}

const UNIT_SPELLING: Record<string, string> = { kg: "Kg", lbs: "Lbs", km: "Km", miles: "Miles" };

/** The API only takes "Kg", "Lbs", "Km" and "Miles"; the logbook's blank sets use lower case ("kg"), which it would refuse. */
export function withApiUnits(sets: LoggedSet[]): LoggedSet[] {
    const spell = <T extends string | null>(unit: T): T => (unit ? (UNIT_SPELLING[unit.toLowerCase()] ?? unit) as T : unit);
    // undefined: left out of the JSON, as the server works the total load out itself.
    return sets.map(s => ({ ...s, ...(s.loadKg !== undefined ? { loadKg: undefined } : {}), weightUnit: spell(s.weightUnit), distanceUnit: spell(s.distanceUnit) }));
}

async function encodeExercises(exercises: LoggedExercise[]): Promise<LoggedExercise[]> {
    return Promise.all(exercises.map(async ex => {
        const withUnits = { ...ex, sets: withApiUnits(ex.sets) };
        return ex.gpxData ? { ...withUnits, gpxData: await encodeGpx(ex.gpxData) } : withUnits;
    }));
}

async function decodeWorkout(log: LoggedWorkout): Promise<LoggedWorkout> {
    return {
        ...log,
        exercises: await Promise.all(log.exercises.map(async ex =>
            ex.gpxData ? { ...ex, gpxData: await decodeGpx(ex.gpxData) } : ex
        )),
    };
}

// ── API functions ─────────────────────────────────────────────────────────────

// Stored without the GPX tracks (megabytes each); a page that needs one waits for the fresh answer.
const logStore = persistedPeek<LoggedWorkout[]>("logs", logs => logs.map(l => ({ ...l, exercises: l.exercises.map(e => (e.gpxData ? { ...e, gpxData: null, hasRoute: true } : e)) })));
let _logsCache: Promise<LoggedWorkout[]> | null = null;

export function getLogs(): Promise<LoggedWorkout[]> {
    if (!_logsCache) {
        // Kept on the device for offline use without the GPX tracks (megabytes each): last session's sets are what's needed.
        const withoutTracks = (logs: LoggedWorkout[]) =>
            logs.map(l => ({ ...l, exercises: l.exercises.map(e => (e.gpxData ? { ...e, gpxData: null, hasRoute: true } : e)) }));
        // Without the tracks from the server too (?tracks=false): a year of rides is megabytes the list never draws. An open
        // log fetches its own (getLog), export asks for them (getLogsWithTracks).
        _logsCache = remember(offlineCache.withFallback("logs", () => fetchFromServer<LoggedWorkout[]>("logs?tracks=false", "GET"), withoutTracks)
            .then(logs => Promise.all(logs.map(decodeWorkout)))
            .then(logs => logStore.track(Promise.resolve(logs)))
            .catch(e => { _logsCache = null; throw e; }));
    }
    return _logsCache;
}

/** Drops the cached logs, e.g. after gear was renamed across them on the server. */
export function forgetLogs(): void {
    _logsCache = null;
    forgetSeries();
}

/** Logs already in memory, if any — lets a page skip its loading state. */
export function peekLogs(): LoggedWorkout[] | undefined {
    return peek(_logsCache) ?? logStore.read();
}

/** Every log with its GPS tracks, for a backup that includes them. Not cached: it can be large. */
export async function getLogsWithTracks(): Promise<LoggedWorkout[]> {
    const logs = await fetchFromServer<LoggedWorkout[]>("logs", "GET");
    return Promise.all(logs.map(decodeWorkout));
}

export async function getLog(logId: string): Promise<LoggedWorkout> {
    const log = await fetchFromServer<LoggedWorkout>(`logs/${logId}`, "GET");
    return decodeWorkout(log);
}

export interface CreateLogRequest {
    /** Relative to the API base; `url` is the same, absolute, for the service worker. */
    path: string;
    url: string;
    body: CreateLoggedWorkoutBody & { clientId: string };
}

/**
 * The POST that creates a log, ready to send: GPX compressed, plus the client id that makes a retry harmless
 * (the server answers a repeated id with the workout it already made). Kept as data so the outbox can store it.
 */
export async function buildCreateLogRequest(
    clientId: string,
    name: string,
    exercises: LoggedExercise[],
    note?: string | null,
    loggedAt?: string,
    sessionRpe?: number | null,
    templateId?: string | null
): Promise<CreateLogRequest> {
    return {
        path: "logs",
        url: `${API_BASE_URL}logs`,
        body: {
            name,
            exercises: await encodeExercises(exercises),
            ...(note != null ? { note } : {}),
            ...(loggedAt ? { loggedAt } : {}),
            ...(sessionRpe != null ? { sessionRpe } : {}),
            ...(templateId ? { templateId } : {}),
            clientId,
        },
    };
}

/** Sends a create request; resolves with the workout's server id. */
export async function sendCreateLog(request: Pick<CreateLogRequest, "path" | "body">): Promise<string> {
    const response = await fetchFromServer<{ loggedWorkoutId: string }>(request.path, "POST", request.body);
    forgetLogs();
    _volumeCache = null;
    return response.loggedWorkoutId;
}

export async function createLog(
    name: string,
    exercises: LoggedExercise[],
    note?: string | null,
    loggedAt?: string,
    sessionRpe?: number | null,
    templateId?: string | null
): Promise<string> {
    return sendCreateLog(await buildCreateLogRequest(newId(), name, exercises, note, loggedAt, sessionRpe, templateId));
}

export interface ImportWorkoutBody {
    name: string;
    loggedAt: string;
    note: string | null;
    sourceId: string | null;
    exercises: LoggedExercise[];
}

export interface ImportResult {
    imported: number;
    skipped: number;
    failures: { index: number; name: string; loggedAt: string; reason: string }[];
    importedIds: string[];
    /** The import in the history, for undo (null when nothing was added). */
    batchId: string | null;
    /** Body log days: added, already in the log, and ones whose body fat was out of range (weight kept). */
    body: { imported: number; skipped: number; droppedBodyFat: number; failures: { date: string; reason: string }[] };
}

export interface ImportBodyDay { date: string; weightKg: number; bodyFatPct: number | null }

export interface ImportMeta {
    fileName: string;
    /** New exercises and templates made for this import, so undo can remove them too. */
    createdExerciseIds: string[];
    createdTemplateIds: string[];
    /** Body log days to add; days already in the log are kept as they are. */
    body?: ImportBodyDay[];
}

/** Imports many workouts in one request (the server skips ones you already have) and records it in the history. */
export async function importLogs(workouts: ImportWorkoutBody[], meta: ImportMeta): Promise<ImportResult> {
    const encoded = await Promise.all(workouts.map(async w => ({ ...w, exercises: await encodeExercises(w.exercises) })));
    const result = await fetchFromServer<ImportResult>("logs/import", "POST", { workouts: encoded, ...meta });
    forgetLogs();
    _volumeCache = null;
    if (meta.body?.length) forgetBody();
    return result;
}

export interface ImportBatchSummary {
    id: string;
    fileName: string;
    importedAt: string;
    workouts: number;
    exercises: number;
    templates: number;
    undoneAt: string | null;
    bodyEntries: number;
    /** Food log days and expenditure estimates a MacroFactor import added (#68). */
    foodDays: number;
    expenditureDays: number;
}

/** Your import history, newest first. */
export function getImportHistory(): Promise<ImportBatchSummary[]> {
    return fetchFromServer<ImportBatchSummary[]>("logs/imports", "GET");
}

export interface UndoImportResult { workouts: number; templates: number; exercises: number; keptExercises: number; bodyEntries: number }

/** Undoes an import from the history: its workouts, templates and unused new exercises. */
export async function undoImportBatch(batchId: string): Promise<UndoImportResult> {
    const result = await fetchFromServer<UndoImportResult>(`logs/imports/${batchId}/undo`, "POST");
    forgetLogs();
    _volumeCache = null;
    if (result.bodyEntries) forgetBody();
    forgetExercises();
    forgetTemplates();
    return result;
}

export async function updateLog(
    logId: string,
    name: string,
    loggedAt: string,
    exercises: LoggedExercise[],
    note?: string | null,
    /** The PUT is a full overwrite: leaving this out clears the rating, so always pass the current one. */
    sessionRpe?: number | null
): Promise<string> {
    const response = await fetchFromServer<{ loggedWorkoutId: string }>(`logs/${logId}`, "PUT", {
        name, loggedAt,
        exercises: await encodeExercises(exercises),
        ...(note != null ? { note } : {}),
        ...(sessionRpe != null ? { sessionRpe } : {}),
    });
    forgetLogs();
    _volumeCache = null;
    return response.loggedWorkoutId;
}

/** Rates (or, with null, clears the rating of) a saved workout without resending the whole log. */
export async function rateLogSession(logId: string, sessionRpe: number | null): Promise<void> {
    await fetchFromServer<unknown>(`logs/${logId}/session-rpe`, "PUT", { sessionRpe });
    forgetLogs();
}

export async function deleteLog(logId: string): Promise<void> {
    await fetchFromServer<unknown>(`logs/${logId}`, "DELETE");
    forgetLogs();
    _volumeCache = null;
}

export interface WorkoutRecording {
    source: string;
    startedAt: string;
    elapsedSeconds: number;
    avgHeartRate: number | null;
    kcal: number | null;
    /** The set peaks you confirmed (seconds after the start); empty until then. */
    peaks: { exerciseOrder: number; setOrder: number; second: number }[];
}

export interface GetWorkoutHeartRateOutput {
    startedAt: string | null;
    seconds: number;
    points: { second: number; bpm: number }[];
    avgBpm: number | null;
    maxBpm: number | null;
}

/** The heart rate during a workout's recording, from your stored heart-rate samples. */
export function getWorkoutHeartRate(logId: string): Promise<GetWorkoutHeartRateOutput> {
    return fetchFromServer<GetWorkoutHeartRateOutput>(`logs/${logId}/heart-rate`, "GET");
}

/** Saves which peak of the recording belongs to which set; the list replaces the last one. */
export async function saveSetPeaks(logId: string, peaks: { exerciseOrder: number; setOrder: number; second: number }[]): Promise<void> {
    await fetchFromServer<unknown>(`logs/${logId}/heart-rate/peaks`, "PUT", { peaks });
    forgetLogs();
}

/** The server takes at most this many ids per request. */
const DELETE_BATCH = 1000;

/** Deletes many logs (in batches); returns how many the server removed. */
export async function deleteLogs(logIds: string[]): Promise<number> {
    let deleted = 0;
    try {
        for (let i = 0; i < logIds.length; i += DELETE_BATCH) {
            const out = await fetchFromServer<{ deleted: number }>("logs/delete", "POST", { ids: logIds.slice(i, i + DELETE_BATCH) });
            deleted += out.deleted;
        }
    } finally {
        forgetLogs();
        _volumeCache = null;
    }
    return deleted;
}

export async function getPRs(filters?: ExerciseFilters): Promise<ExercisePrResponse[]> {
    return fetchFromServer<ExercisePrResponse[]>(`logs/pr${buildExerciseParams(filters)}`, "GET");
}

let _volumeCache: Promise<ExerciseVolumeResponse[]> | null = null;

export function getVolume(filters?: VolumeFilters): Promise<ExerciseVolumeResponse[]> {
    if (!filters) {
        if (!_volumeCache) {
            _volumeCache = remember(fetchFromServer<ExerciseVolumeResponse[]>("logs/volume", "GET")
                .catch(e => { _volumeCache = null; throw e; }));
        }
        return _volumeCache;
    }
    return fetchFromServer<ExerciseVolumeResponse[]>(`logs/volume${buildVolumeParams(filters)}`, "GET");
}

// ── Query param helpers ───────────────────────────────────────────────────────

function buildExerciseParams(filters?: ExerciseFilters): string {
    if (!filters) return "";
    const p = new URLSearchParams();
    if (filters.name) p.set("Name", filters.name);
    filters.targetMuscleGroups?.forEach(m => p.append("TargetMuscleGroups", m));
    filters.exerciseTypes?.forEach(t => p.append("ExerciseTypes", t));
    const s = p.toString();
    return s ? `?${s}` : "";
}

function buildVolumeParams(filters?: VolumeFilters): string {
    if (!filters) return "";
    const p = new URLSearchParams();
    if (filters.name) p.set("Name", filters.name);
    filters.targetMuscleGroups?.forEach(m => p.append("TargetMuscleGroups", m));
    filters.exerciseTypes?.forEach(t => p.append("ExerciseTypes", t));
    if (filters.fromYear !== undefined) p.set("FromYear", String(filters.fromYear));
    if (filters.fromMonth !== undefined) p.set("FromMonth", String(filters.fromMonth));
    if (filters.toYear !== undefined) p.set("ToYear", String(filters.toYear));
    if (filters.toMonth !== undefined) p.set("ToMonth", String(filters.toMonth));
    const s = p.toString();
    return s ? `?${s}` : "";
}

export function peekVolume(): ExerciseVolumeResponse[] | undefined {
    return peek(_volumeCache);
}
