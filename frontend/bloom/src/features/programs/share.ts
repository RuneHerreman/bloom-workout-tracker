// Sharing a program as a file, with its templates inside so it works on the other side.
import { downloadBlob } from "../export/exportData.ts";
import type { Exercise } from "../exercises/api.ts";
import { deleteTemplate, type WorkoutTemplate } from "../templates/api.ts";
import { buildShareFile, importSharedTemplate, MAX_SHARE_BYTES, type SharedTemplateBody } from "../templates/share.ts";
import { saveProgram } from "./api.ts";
import type { ProgramData, ProgramWeekData } from "./types.ts";
import {t} from "../../i18n/index.ts";

export const PROGRAM_FORMAT = "bloom.program";
export const PROGRAM_VERSION = 1;

export interface SharedProgramBody {
    format: string;
    version: number;
    name: string;
    weeks: ProgramWeekData[];
    /** `template` is an index into `templates`. */
    days: { weekday: string; template: number }[];
    templates: SharedTemplateBody[];
}

export function buildProgramFile(program: ProgramData, templates: WorkoutTemplate[], exercises: Record<string, Exercise>): SharedProgramBody {
    const used = [...new Set(program.days.flatMap(d => (d.templateId ? [d.templateId] : [])))].flatMap(id => templates.filter(entry => entry.id === id));
    return {
        format: PROGRAM_FORMAT,
        version: PROGRAM_VERSION,
        name: program.name,
        weeks: program.weeks.map(w => ({ rir: w.rir ?? null, repsDelta: w.repsDelta, setDelta: w.setDelta, deload: w.deload, cardioKm: null })),
        // A day whose template was deleted is left out: the other side couldn't use it either.
        days: program.days.flatMap(d => {
            const at = used.findIndex(entry => entry.id === d.templateId);
            return at < 0 ? [] : [{ weekday: d.weekday, template: at }];
        }),
        templates: used.map(entry => buildShareFile(entry, exercises)),
    };
}

const filename = (name: string) => `bloom-program-${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "program"}.json`;

/** The phone's share sheet where it takes files, otherwise a download. */
export async function shareProgram(body: SharedProgramBody): Promise<"shared" | "downloaded" | "cancelled"> {
    const file = new File([JSON.stringify(body, null, 2)], filename(body.name), { type: "application/json" });
    if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: body.name });
            return "shared";
        } catch (e) {
            if ((e as Error).name === "AbortError") return "cancelled";
        }
    }
    downloadBlob(file, file.name);
    return "downloaded";
}

const NOT_A_PROGRAM = t("This isn't a Bloom program file.");

/** The checks the file itself can answer; the server checks each template and the program again on import. */
export async function readProgramFile(file: File): Promise<SharedProgramBody> {
    if (file.size > MAX_SHARE_BYTES * 8) throw new Error(t("This file is too large to be a Bloom program."));
    let body: Partial<SharedProgramBody> | null;
    try {
        body = JSON.parse(await file.text());
    } catch {
        throw new Error(NOT_A_PROGRAM);
    }
    if (body?.format !== PROGRAM_FORMAT || typeof body.version !== "number") throw new Error(NOT_A_PROGRAM);
    if (body.version > PROGRAM_VERSION) throw new Error(t("This file comes from a newer version of Bloom. Update your server to import it."));
    if (!Array.isArray(body.weeks) || !Array.isArray(body.days) || !Array.isArray(body.templates)) throw new Error(NOT_A_PROGRAM);
    return body as SharedProgramBody;
}

/** Copies of its templates first, then the program pointing at them. Nothing stays linked to the sender. */
/**
 * Imports the program with its templates, all or nothing: when a step fails, the templates it already added are deleted
 * again before the error is passed on (custom exercises it made stay, they are harmless and reusable).
 */
export async function importProgram(body: SharedProgramBody): Promise<ProgramData> {
    const ids: string[] = [];
    try {
        for (const template of body.templates) ids.push((await importSharedTemplate(template, false)).workoutTemplateId!);
        return await saveProgram(null, {
            name: body.name,
            weeks: body.weeks,
            days: body.days.flatMap(d => (ids[d.template] ? [{ weekday: d.weekday, templateId: ids[d.template]!, cardioSessionId: null, longRun: false, fuelRehearsal: false }] : [])),
        });
    } catch (e) {
        await Promise.all(ids.map(id => deleteTemplate(id).catch(() => undefined)));
        throw e;
    }
}
