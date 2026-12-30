// Files from a watch or bike computer (.fit, bare, gzipped or zipped): the server reads them, GPX and TCX are read here (gpxUtils.ts).

import { API_BASE_URL, fetchFromServer, type ApiError } from "../../assets/js/data/apiClient.ts";
import type { components } from "../../assets/js/data/api.gen.ts";
import { t } from "../../i18n/index.ts";
import { forgetLogs } from "./api.ts";
import { FIT_PREFIX, type GpxStats } from "./gpxUtils.ts";

export type TrackFileLog = components["schemas"]["TrackFileLogData"];

export interface FitSummary extends GpxStats {
    startedAt: string;
    /** Its simplified line; undefined without GPS. */
    line?: string;
}

/** As the server's own limit. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Whether the server has to read it: a FIT file, or something packed. Goes by what is in it, as a phone may lose the file's name. */
export async function isPacked(file: File): Promise<boolean> {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
    return starts(0x1f, 0x8b) || starts(0x50, 0x4b, 3, 4) || String.fromCharCode(...head.subarray(8, 12)) === ".FIT";
}

/** What was read this session, by file, so a card that comes back needn't ask again. */
const read = new Map<string, FitSummary>();
export const peekFit = (file: string) => read.get(file);

/** Reads a file without saving anything. `logs`: what it may already be logged as, the likeliest first. */
export async function readTrackFile(body: Blob): Promise<{ file: string; summary: FitSummary; logs: TrackFileLog[] }> {
    if (body.size > MAX_FILE_BYTES) throw { failure: true, error: "The file is too large." } satisfies ApiError;
    const response = await fetch(`${API_BASE_URL}routes/files`,
        { method: "POST", credentials: "include", headers: { "Content-Type": "application/octet-stream" }, body })
        .catch(() => { throw { failure: true, unreachable: true, error: t("Can't reach Bloom right now. Check your connection and try again.") } satisfies ApiError; });
    const json = await response.json().catch(() => null) as (components["schemas"]["ReadTrackFileOutput"] & { detail?: string }) | null;
    if (!response.ok || !json) throw { failure: true, status: response.status, error: response.status === 413 ? "The file is too large." : json?.detail } satisfies ApiError;
    const file = FIT_PREFIX + json.file;
    const summary: FitSummary = {
        startedAt: json.startedAt,
        distanceKm: Number(json.distanceM) / 1000,
        durationMs: Number(json.elapsedSeconds) * 1000,
        elevationGainM: Number(json.elevationGainM ?? 0),
        line: json.polyline ?? undefined,
    };
    read.set(file, summary);
    return { file, summary, logs: json.loggedAs };
}

/** What is in a file that was attached before (a draft that is opened again). */
export async function fitSummary(file: string): Promise<FitSummary> {
    const known = read.get(file);
    if (known) return known;
    const bytes = Uint8Array.from(atob(file.slice(FIT_PREFIX.length)), c => c.charCodeAt(0));
    return (await readTrackFile(new Blob([bytes]))).summary;
}

/** A key for `useLoad`: the end of a packed file is its checksum and length. */
export const fitKey = (file: string) => `fit:${file.length}:${file.slice(-24)}`;

/** Puts a file on a log that is there already. */
export async function addTrackFile(workoutId: string, file: string): Promise<void> {
    await fetchFromServer(`routes/${encodeURIComponent(workoutId)}/file`, "PUT", { file: file.slice(FIT_PREFIX.length) });
    forgetLogs();
}

/** Why a file couldn't be used, in the user's language. */
export function trackFileError(e: unknown): string {
    const reasons: Record<string, string> = {
        "The file is empty.": t("The file is empty."),
        "The file is damaged.": t("The file is damaged."),
        "The file is corrupt (bad compression).": t("The file is damaged."),
        "The file is too large.": t("The file is too large."),
        "The file isn't a workout.": t("The file isn’t a workout."),
        "The file isn't a FIT file.": t("The file isn’t a GPX, TCX or FIT file."),
        "The file has no recorded data.": t("The file has no recorded data."),
        "The file holds more than one sport.": t("The file holds more than one sport."),
        "The zip has no FIT file.": t("The zip has no FIT file."),
        "The zip has more than one FIT file.": t("The zip has more than one FIT file."),
    };
    const { error, unreachable } = (e ?? {}) as Partial<ApiError>;
    return (error && (reasons[error] ?? (unreachable ? error : undefined))) || t("Bloom couldn’t read this file.");
}
