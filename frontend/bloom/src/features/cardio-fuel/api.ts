import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { FuelSport, Intake } from "./fuelMath.ts";

export interface Race {
    id: string;
    name: string;
    /** yyyy-MM-dd */
    date: string;
    /** HH:mm:ss */
    startTime: string;
    sport: FuelSport;
    distanceKm: number | null;
    /** The expected total; the legs are for a triathlon only. */
    minutes: number;
    swimMinutes: number | null;
    bikeMinutes: number | null;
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
