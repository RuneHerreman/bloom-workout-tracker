// Sharing one template with another Bloom server as a file: no ids of yours, no history.
import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { downloadBlob, templatesFilename } from "../export/exportData.ts";
import { forgetExercises, type CustomExerciseBody, type Exercise } from "../exercises/api.ts";
import { forgetTemplates, type TemplateExercise, type WorkoutTemplate } from "./api.ts";
import {t} from "../../i18n/index.ts";

export const SHARE_FORMAT = "bloom.template";
export const SHARE_VERSION = 1;
export const MAX_SHARE_BYTES = 256 * 1024;

export interface SharedTemplateBody {
    format: string;
    version: number;
    name: string;
    exercises: TemplateExercise[];
    catalogExercises: { id: string; name: string }[];
    customExercises: { id: string; exercise: CustomExerciseBody }[];
}

export interface ImportSharedTemplateResponse {
    name: string;
    exercises: { name: string; sets: number; isNew: boolean }[];
    workoutTemplateId: string | null;
}

export function buildShareFile(template: WorkoutTemplate, exercises: Record<string, Exercise>): SharedTemplateBody {
    const ids = [...new Set(template.exercises.map(e => e.exerciseId))];
    const used = ids.map(id => {
        const exercise = exercises[id];
        // Without its details the friend's server couldn't match or create it.
        if (!exercise) throw new Error(t("The exercises are still loading. Try again in a moment."));
        return exercise;
    });
    return {
        format: SHARE_FORMAT,
        version: SHARE_VERSION,
        name: template.name,
        // Field by field, so nothing else the server sends along ends up in a file for someone else.
        exercises: [...template.exercises].sort((a, b) => a.order - b.order).map(e => ({
            exerciseId: e.exerciseId,
            order: e.order,
            note: e.note ?? null,
            gear: e.gear ?? [],
            group: e.group ? { letter: e.group.letter, position: e.group.position } : null,
            loadStyle: e.loadStyle ?? null,
            backOffPercent: e.backOffPercent ?? null,
            sets: e.sets.map(s => ({
                type: s.type, order: s.order, reps: s.reps, rir: s.rir ?? null, marker: s.marker ?? null,
                duration: s.duration, distance: s.distance, distanceUnit: s.distanceUnit,
            })),
        })),
        catalogExercises: used.filter(e => !e.isCustom).map(e => ({ id: e.id, name: e.name })),
        customExercises: used.filter(e => e.isCustom).map(e => ({
            id: e.id,
            exercise: {
                name: e.name, description: e.description, type: e.type,
                targetMuscles: e.targetMuscles, bodyweightShare: e.bodyweightShare ?? null,
            },
        })),
    };
}

/** The phone's share sheet where it takes files, otherwise a download. */
export async function shareTemplate(template: WorkoutTemplate, exercises: Record<string, Exercise>): Promise<"shared" | "downloaded" | "cancelled"> {
    const json = JSON.stringify(buildShareFile(template, exercises), null, 2);
    const filename = templatesFilename([template]);
    const file = new File([json], filename, { type: "application/json" });
    if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: template.name });
            return "shared";
        } catch (e) {
            if ((e as Error).name === "AbortError") return "cancelled";
        }
    }
    downloadBlob(file, filename);
    return "downloaded";
}

const NOT_A_TEMPLATE = t("This isn't a Bloom template file.");

/** The checks the file itself can answer; the server validates everything again. */
export async function readShareFile(file: File): Promise<SharedTemplateBody> {
    if (file.size > MAX_SHARE_BYTES) throw new Error(t("This file is too large to be a Bloom template."));
    let body: Partial<SharedTemplateBody> | null;
    try {
        body = JSON.parse(await file.text());
    } catch {
        throw new Error(NOT_A_TEMPLATE);
    }
    if (body?.format !== SHARE_FORMAT || typeof body.version !== "number") throw new Error(NOT_A_TEMPLATE);
    if (body.version > SHARE_VERSION) throw new Error(t("This file comes from a newer version of Bloom. Update your server to import it."));
    return body as SharedTemplateBody;
}

export async function importSharedTemplate(body: SharedTemplateBody, preview: boolean): Promise<ImportSharedTemplateResponse> {
    let response: ImportSharedTemplateResponse;
    try {
        response = await fetchFromServer<ImportSharedTemplateResponse>(`templates/import?preview=${preview}`, "POST", body);
    } catch (e) {
        const error = e as { status?: number; errors?: unknown; error?: string };
        // Field-by-field validation errors mean nothing to the person holding the file.
        if (error.status === 400 && error.errors) throw new Error(t("This template file is damaged and can't be imported."));
        throw new Error(error.error ?? t("Couldn't import that file."));
    }
    if (!preview) {
        forgetTemplates();
        forgetExercises();
    }
    return response;
}
