import { fetchFromServer } from "../../assets/js/data/apiClient.ts";

// Training load (#87): daily session-RPE load with fitness, fatigue and form.

export interface TrainingLoadDay {
    /** yyyy-MM-dd */
    date: string;
    /** 0 on a rest day, null when the day's sessions have no load. */
    load: number | null;
    /** Null before the first session with a load. */
    fitness: number | null;
    fatigue: number | null;
    /** Null in the first four weeks. */
    form: number | null;
    /** Sessions that day without a load. */
    missing: number;
    trimp: number | null;
}

export interface LoadCoverage {
    sessions: number;
    notRated: number;
    noLength: number;
    estimatedLength: number;
}

export interface TrainingLoadData {
    days: TrainingLoadDay[];
    fitnessDays: number;
    fatigueDays: number;
    minutesPerSet: number;
    building: boolean;
    dataDays: number;
    /** How much fitness changed over the last 7 days. */
    ramp: number | null;
    coverage: LoadCoverage;
    trimpMethod: "Banister" | "Edwards" | null;
    heartRateSessions: number;
}

export interface GetTrainingLoadOutput {
    /** Null when Training science is switched off. */
    load: TrainingLoadData | null;
}

/** `from` and `to`: yyyy-MM-dd, inclusive. Asked again every time, because every logged session changes it. */
export async function getTrainingLoad(from: string, to: string): Promise<TrainingLoadData | null> {
    return (await fetchFromServer<GetTrainingLoadOutput>(`training-load?from=${from}&to=${to}`, "GET")).load;
}
