import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { localToday } from "../body/api.ts";
import { shiftDate } from "../food/timeline.ts";

// Predictions with a range (#92): race times and where a lift is heading.

export interface RacePredictionData {
    /** "5k", "10k", "half" or "marathon". */
    key: string;
    label: string;
    /** Null when it's too far beyond anything they ran. */
    seconds: number | null;
    fastSeconds: number | null;
    slowSeconds: number | null;
    /** When there's no time: the effort it takes to say something, e.g. "10 km". */
    neededLabel: string | null;
    /** The effort it's worked out from, e.g. "5 km". */
    fromLabel: string;
    fromSeconds: number;
    /** yyyy-MM-dd */
    fromDate: string;
}

export interface RacePredictionsData {
    exponent: number;
    /** The exponent is fitted from their own times; otherwise it's the population's. */
    personal: boolean;
    /** How far off it was for their own records, in %; null with too few to say. */
    typicalErrorPct: number | null;
    checks: number;
    races: RacePredictionData[];
}

export interface GetRacePredictionsOutput {
    /** Null when switched off, or with nothing to go by. */
    predictions: RacePredictionsData | null;
}

export interface LiftPredictionDay {
    /** yyyy-MM-dd */
    date: string;
    kg: number;
    /** 8 in 10 sessions are expected between low and high. */
    lowKg: number;
    highKg: number;
}

export interface LiftPredictionData {
    /** Today and every day of the next 12 weeks. */
    days: LiftPredictionDay[];
    sessions: number;
    /** How far off predictions four weeks ahead were; null with too few to say. */
    typicalErrorKg: number | null;
    typicalErrorPct: number | null;
    checks: number;
}

export interface GetLiftPredictionOutput {
    /** Null when switched off, or with too little history. */
    prediction: LiftPredictionData | null;
}

/** Asked again every time, because everything that's logged can change it. */
export const getRacePredictions = async () =>
    (await fetchFromServer<GetRacePredictionsOutput>(`predictions/races?today=${localToday()}`, "GET")).predictions;

/** What was predicted on a day; `before`: from what was run up to two days before it, so a race that day isn't in its own prediction. */
export const getRacePredictionsOn = async (date: string, before = false) =>
    (await fetchFromServer<GetRacePredictionsOutput>(`predictions/races?today=${before ? shiftDate(date, -2) : date}`, "GET")).predictions;

export const getLiftPrediction = async (exerciseId: string) =>
    (await fetchFromServer<GetLiftPredictionOutput>(`predictions/lifts/${encodeURIComponent(exerciseId)}?today=${localToday()}`, "GET")).prediction;

export interface CriticalSpeedComparison {
    key: string;
    label: string;
    /** Median miss in %, over `checks` of their own records. */
    csMissPct: number;
    riegelMissPct: number;
    checks: number;
    better: "CriticalSpeed" | "Riegel" | "Equal";
}

export interface CriticalSpeedData {
    paceSecondsPerKm: number;
    dPrimeM: number;
    fastSecondsPerKm: number | null;
    slowSecondsPerKm: number | null;
    stdErrPct: number | null;
    /** The error is unknown or above 2%. */
    provisional: boolean;
    comparisons: CriticalSpeedComparison[];
}

export interface CriticalSpeedOutput {
    /** Null when switched off, or there is no fit yet (see `gap`). */
    data: CriticalSpeedData | null;
    gap: "NeedsEfforts" | "NeedsSpread" | "NoFit" | null;
    used: { label: string; distanceM: number; seconds: number }[];
}

export const getCriticalSpeed = () =>
    fetchFromServer<CriticalSpeedOutput>(`predictions/critical-speed?today=${localToday()}`, "GET");
