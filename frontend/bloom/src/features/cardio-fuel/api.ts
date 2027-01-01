import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { FuelSport, Intake } from "./fuelMath.ts";

/** How hard it's meant to be. */
export type RaceEffort = "AllOut" | "Steady" | "ForFun";

/** The hills of the run: its length and the height at evenly spread points. */
export interface RaceCourse { lengthM: number; heightsM: number[] }

export interface RaceResult {
    seconds: number;
    swimSeconds: number | null;
    transition1Seconds: number | null;
    bikeSeconds: number | null;
    transition2Seconds: number | null;
    runSeconds: number | null;
    /** 1 (bad) to 5 (great). */
    feel: number | null;
    /** The logged workout it is, for its splits. */
    workoutId: string | null;
}

export interface Race {
    id: string;
    name: string;
    /** yyyy-MM-dd */
    date: string;
    /** HH:mm:ss */
    startTime: string;
    sport: FuelSport;
    distanceKm: number | null;
    /** The time aimed for; the legs and transitions are for a triathlon only. */
    minutes: number;
    swimMinutes: number | null;
    bikeMinutes: number | null;
    transition1Minutes: number | null;
    transition2Minutes: number | null;
    swimKm: number | null;
    bikeKm: number | null;
    runKm: number | null;
    effort: RaceEffort;
    course: RaceCourse | null;
    /** Null = not raced yet, or not said. */
    result: RaceResult | null;
}

export interface CardioFuel {
    limitGramsPerHour: number;
    limitSetAt: string | null;
    races: Race[];
    intakes: (Intake & { workoutId: string })[];
}

interface FuelOutput { fuel: CardioFuel }

const send = async (path: string, verb: string, body?: unknown) =>
    (await fetchFromServer<FuelOutput>(`cardio-fuel${path}`, verb, body)).fuel;

export const getCardioFuel = () => send("", "GET");
export const saveRace = ({ id, ...body }: Race) => send(`/races/${id}`, "PUT", body);
export const deleteRace = (id: string) => send(`/races/${id}`, "DELETE");
export const logIntake = (workoutId: string, body: Intake) => send(`/intakes/${workoutId}`, "PUT", body);
export const setGutLimit = (gramsPerHour: number) => send("/limit", "PUT", { gramsPerHour });
