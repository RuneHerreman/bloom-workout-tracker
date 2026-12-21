export interface ProgramDayData {
    /** "Monday" to "Sunday". */
    weekday: string;
    /** A strength template; null on a cardio-only day. */
    templateId: string | null;
    /** A cardio session; null on a strength-only day. */
    cardioSessionId: string | null;
    /** The week's long run. */
    longRun: boolean;
    /** Practise the race-day fuel: uses the plan's race rate. */
    fuelRehearsal: boolean;
}

export interface ProgramWeekData {
    /** The RIR for every working set that week; null keeps the template's. */
    rir: number | null;
    repsDelta: number;
    setDelta: number;
    deload: boolean;
    /** The km of cardio the week aims for; a deload week is the recovery week. */
    cardioKm: number | null;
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
    /** The race (Cardio fuel) the program is aimed at. */
    raceId: string | null;
    /** Race day: the last day of a program aimed at a race. */
    endDate: string | null;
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
    raceId?: string | null;
}

export interface MoveProgramWorkoutBody {
    to?: string | null;
}
