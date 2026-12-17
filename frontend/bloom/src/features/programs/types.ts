export interface ProgramDayData {
    /** "Monday" to "Sunday". */
    weekday: string;
    templateId: string;
}

export interface ProgramWeekData {
    /** The RIR for every working set that week; null keeps the template's. */
    rir: number | null;
    repsDelta: number;
    setDelta: number;
    deload: boolean;
}

export interface ProgramChangeData {
    /** The day the workout was planned on (yyyy-MM-dd). */
    date: string;
    /** The day it moved to; null = skipped. */
    to: string | null;
}

export interface ProgramData {
    id: string;
    name: string;
    days: ProgramDayData[];
    weeks: ProgramWeekData[];
    changes: ProgramChangeData[];
    startDate: string | null;
    repeats: boolean;
}

export interface ListProgramsOutput {
    programs: ProgramData[];
}

export interface SaveProgramOutput {
    program: ProgramData;
}

export interface SetProgramStartOutput {
    program: ProgramData;
}

export interface MoveProgramWorkoutOutput {
    program: ProgramData;
}

export interface CreateProgramBody {
    name: string;
    days: ProgramDayData[];
    weeks: ProgramWeekData[];
}

export type UpdateProgramBody = CreateProgramBody;

export interface SetProgramStartBody {
    startDate?: string | null;
    repeats: boolean;
}

export interface MoveProgramWorkoutBody {
    to?: string | null;
}
