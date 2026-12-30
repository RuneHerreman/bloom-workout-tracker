import type { SessionTimes } from "./sessionLength.ts";
import { persistedPeek } from "../../utils/persistedPeek.ts";
import { forgetBody } from "../body/api.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import { API_BASE_URL, fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import { newId } from "../../utils/id.ts";
import { forgetExercises } from "../exercises/api.ts";
import { forgetTemplates, forgetUpNext } from "../templates/api.ts";
import type { DistanceUnit } from "../../types.ts";
import type { ExerciseGroup } from "../../assets/js/data/apiShared.ts";
import { forgetSeries } from "../insights/api.ts";
import { forgetRoutePolylines } from "../routes/api.ts";
import { FIT_PREFIX, isFit } from "./gpxUtils.ts";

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

/** Drop set and failure are strength only, recovery and cool-down cardio only. */
export type SetMarker = "WarmUp" | "DropSet" | "Failure" | "Recovery" | "CoolDown";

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

/** Counts as a workout: everyday activity (a ride to school) doesn't. */
export const isWorkout = (l: { kind?: WorkoutKind | null }) => l.kind !== "Everyday";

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

/** Everyday: a ride to school or a walk. It counts for calories, load and distance goals, never as a workout. */
export type WorkoutKind = "Workout" | "Everyday";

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
    /** Absent on drafts and copies from before the tag existed: a workout. */
    kind?: WorkoutKind;
    /** When it started and finished; null or absent when its length wasn't recorded. A draft has its start only. */
    startedAt?: string | null;
    endedAt?: string | null;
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
    /** A session logged live; the server ignores a length under 5 minutes or over 4 hours. */
    startedAt?: string | null;
    endedAt?: string | null;
    /** Left out: a workout. */
    kind?: WorkoutKind;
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
    /** Left out keeps the recorded length. */
    sessionMinutes?: number | null;
    /** Left out keeps what it was. */
    kind?: WorkoutKind;
}

export interface SetWorkoutKindBody {
    kind: WorkoutKind;
}

export interface UpdateLoggedWorkoutResponse {
    loggedWorkoutId: string;
}



// ── Filter types ──────────────────────────────────────────────────────────────

// ── GPX encoding ─────────────────────────────────────────────────────────────
// GPX XML is gzip-compressed then base64-encoded before sending. This reduces
// a typical 5 MB GPX file to ~50 KB on the wire and prevents EF Core OOM when
// it serializes the jsonb column.
// Detection: gzip magic bytes 0x1F 0x8B at the start of the decoded buffer.
// Fallback: plain base64 (previous format) and raw XML (oldest rows) both work.

async function gzipToBase64(data: Uint8Array): Promise<string> {
    const cs = new CompressionStream("gzip");
    const writer = cs.writable.getWriter();
    writer.write(data as Uint8Array<ArrayBuffer>);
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

/** A track file as the server stores it: base64 of gzip. */
export async function encodeGpx(xml: string): Promise<string> {
    if (isFit(xml)) return xml.slice(FIT_PREFIX.length);
    return gzipToBase64(new TextEncoder().encode(xml));
}

export async function decodeGpx(stored: string): Promise<string> {
    if (!stored || stored.trimStart().startsWith("<")) return stored; // legacy raw XML
    const binary = atob(stored);
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        // gzip-compressed
        const file = await gunzipFromBase64(stored);
        return new TextDecoder("latin1").decode(file.subarray(8, 12)) === ".FIT" ? FIT_PREFIX + stored : new TextDecoder().decode(file);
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

const withoutTracks = (logs: LoggedWorkout[]) =>
    logs.map(l => ({ ...l, exercises: l.exercises.map(e => (e.gpxData ? { ...e, gpxData: null, hasRoute: true } : e)) }));

/** One kind of log, shared between pages and kept on the device for offline use. */
function logList(key: string, path: string) {
    // Stored without the GPX tracks (megabytes each); a page that needs one waits for the fresh answer.
    const store = persistedPeek<LoggedWorkout[]>(key, withoutTracks);
    let cache: Promise<LoggedWorkout[]> | null = null;
    return {
        get(): Promise<LoggedWorkout[]> {
            // Without the tracks from the server too (?tracks=false): a year of rides is megabytes the list never draws. An open
            // log fetches its own (getLog), export asks for them (getLogsWithTracks).
            cache ??= remember(offlineCache.withFallback(key, () => fetchFromServer<LoggedWorkout[]>(path, "GET"), withoutTracks)
                .then(logs => Promise.all(logs.map(decodeWorkout)))
                .then(logs => store.track(Promise.resolve(logs)))
                .catch(e => { cache = null; throw e; }));
            return cache;
        },
        peek: (): LoggedWorkout[] | undefined => peek(cache) ?? store.read(),
        forget: () => { cache = null; },
    };
}

const workouts = logList("logs", "logs?tracks=false");
const everyday = logList("everyday-logs", "logs?tracks=false&kind=Everyday");

/** Your workouts. Everyday activity is a list of its own (getEverydayLogs), so nothing counts it by accident. */
export const getLogs = workouts.get;

/** Rides to school, walks: logged like workouts, never counted as one. */
export const getEverydayLogs = everyday.get;

/** Both kinds, for what is about the log itself: is it there already, what is it called, which exercises are in use. */
export async function getLogsOfEveryKind(): Promise<LoggedWorkout[]> {
    return (await Promise.all([getLogs(), getEverydayLogs()])).flat();
}

/** Drops the cached logs, e.g. after gear was renamed across them on the server. */
export function forgetLogs(): void {
    workouts.forget();
    everyday.forget();
    forgetUpNext();
    forgetRoutePolylines();
    forgetSeries();
}

/** Logs already in memory, if any — lets a page skip its loading state. */
export const peekLogs = workouts.peek;
export const peekEverydayLogs = everyday.peek;

export function peekLogsOfEveryKind(): LoggedWorkout[] | undefined {
    const [w, e] = [peekLogs(), peekEverydayLogs()];
    return w && e ? [...w, ...e] : undefined;
}

/** Every log of both kinds with its GPS tracks, for a backup that includes them. Not cached: it can be large. */
export async function getLogsWithTracks(): Promise<LoggedWorkout[]> {
    const logs = await fetchFromServer<LoggedWorkout[]>("logs?kind=All", "GET");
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
    templateId?: string | null,
    times?: SessionTimes,
    kind?: WorkoutKind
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
            ...(times?.startedAt && times.endedAt ? { startedAt: times.startedAt, endedAt: times.endedAt } : {}),
            ...(kind ? { kind } : {}),
            clientId,
        },
    };
}

/** Sends a create request; resolves with the workout's server id. */
export async function sendCreateLog(request: Pick<CreateLogRequest, "path" | "body">): Promise<string> {
    const response = await fetchFromServer<{ loggedWorkoutId: string }>(request.path, "POST", request.body);
    forgetLogs();
    return response.loggedWorkoutId;
}

export async function createLog(
    name: string,
    exercises: LoggedExercise[],
    note?: string | null,
    loggedAt?: string,
    sessionRpe?: number | null,
    templateId?: string | null,
    times?: SessionTimes,
    kind?: WorkoutKind
): Promise<string> {
    return sendCreateLog(await buildCreateLogRequest(newId(), name, exercises, note, loggedAt, sessionRpe, templateId, times, kind));
}

export interface ImportWorkoutBody {
    name: string;
    loggedAt: string;
    note: string | null;
    sourceId: string | null;
    exercises: LoggedExercise[];
    /** Left out: a workout. */
    kind?: WorkoutKind;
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
    sessionRpe?: number | null,
    /** Only when the length was changed: left out, the recorded one stays. */
    sessionMinutes?: number,
    /** Only when it was changed: left out, it stays what it was. */
    kind?: WorkoutKind
): Promise<string> {
    const response = await fetchFromServer<{ loggedWorkoutId: string }>(`logs/${logId}`, "PUT", {
        name, loggedAt,
        exercises: await encodeExercises(exercises),
        ...(note != null ? { note } : {}),
        ...(sessionRpe != null ? { sessionRpe } : {}),
        ...(sessionMinutes != null ? { sessionMinutes } : {}),
        ...(kind ? { kind } : {}),
    });
    forgetLogs();
    return response.loggedWorkoutId;
}

/** Rates (or, with null, clears the rating of) a saved workout without resending the whole log. */
export async function rateLogSession(logId: string, sessionRpe: number | null): Promise<void> {
    await fetchFromServer<unknown>(`logs/${logId}/session-rpe`, "PUT", { sessionRpe });
    forgetLogs();
}

/** Makes a log everyday activity, or a workout again. */
export async function setLogKind(logId: string, kind: WorkoutKind): Promise<void> {
    const body: SetWorkoutKindBody = { kind };
    await fetchFromServer<unknown>(`logs/${logId}/kind`, "PUT", body);
    forgetLogs();
}

export async function deleteLog(logId: string): Promise<void> {
    await fetchFromServer<unknown>(`logs/${logId}`, "DELETE");
    forgetLogs();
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
    }
    return deleted;
}
