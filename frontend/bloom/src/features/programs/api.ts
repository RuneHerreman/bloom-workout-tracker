import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import { localToday } from "../body/api.ts";
import { searchExercises } from "../exercises/api.ts";
import { getTemplates, type WorkoutTemplate } from "../templates/api.ts";
import { legExercises } from "./lifting.ts";
import { sessionPlans, type SessionPlans } from "./sessionMatch.ts";
import { activeProgram, adjustTemplate, dayOf, weekOf } from "./programMath.ts";
import type {
    CreateProgramBody, LinkProgramWorkoutBody, LinkProgramWorkoutOutput, ListProgramsOutput, MoveProgramWorkoutBody, MoveProgramWorkoutOutput, ProgramData,
    SaveProgramOutput, SetProgramStartBody, SetProgramStartOutput, SkipProgramWorkoutsBody, SkipProgramWorkoutsOutput,
} from "./types.ts";

export async function getPrograms(): Promise<ProgramData[]> {
    return (await offlineCache.withFallback("programs", () => fetchFromServer<ListProgramsOutput>("programs", "GET"))).programs;
}

export async function saveProgram(id: string | null, body: CreateProgramBody): Promise<ProgramData> {
    return (await fetchFromServer<SaveProgramOutput>(id ? `programs/${id}` : "programs", id ? "PUT" : "POST", body)).program;
}

export async function deleteProgram(id: string): Promise<void> {
    await fetchFromServer<void>(`programs/${id}`, "DELETE");
}

export async function setProgramStart(id: string, body: SetProgramStartBody): Promise<ProgramData> {
    return (await fetchFromServer<SetProgramStartOutput>(`programs/${id}/start`, "PUT", body)).program;
}

export async function moveProgramWorkout(id: string, date: string, body: MoveProgramWorkoutBody): Promise<ProgramData> {
    return (await fetchFromServer<MoveProgramWorkoutOutput>(`programs/${id}/days/${date}`, "PUT", body)).program;
}

/** Says by hand which logged workout did the one planned on `date`; null = none of them. */
export async function linkProgramWorkout(id: string, date: string, body: LinkProgramWorkoutBody): Promise<ProgramData> {
    return (await fetchFromServer<LinkProgramWorkoutOutput>(`programs/${id}/days/${date}/workout`, "PUT", body)).program;
}

/** Skips several at once because of being sick; getting better brings back those still to come. */
export async function skipProgramWorkouts(id: string, body: SkipProgramWorkoutsBody): Promise<ProgramData> {
    return (await fetchFromServer<SkipProgramWorkoutsOutput>(`programs/${id}/skip`, "POST", body)).program;
}

/** What a program's days ask for, to hold the logged workouts against (`weekSlots`). */
export const getSessionPlans = async (): Promise<SessionPlans> => sessionPlans(await getTemplates(), await searchExercises().catch(() => []));

/** The template to start a session from: with this week's changes when the running program has it. */
export async function templateForToday(template: WorkoutTemplate): Promise<WorkoutTemplate> {
    const program = activeProgram(await getPrograms());
    if (!program?.days.some(d => d.templateId === template.id)) return template;
    const week = weekOf(program, localToday());
    if (!week) return template;
    return adjustTemplate(template, week.plan, dayOf(program, template.id, localToday()), legExercises(await searchExercises().catch(() => [])));
}
