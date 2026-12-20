import { fetchFromServer } from "../../assets/js/data/apiClient.ts";

export type Sport = "Run" | "Ride" | "Swim";
export type StepKind = "WarmUp" | "Work" | "Recovery" | "CoolDown";
export type Target = "None" | "Pace" | "HeartRateZone";

export interface Step {
    kind: StepKind;
    endsBy: "Distance" | "Time";
    /** Metres or seconds, by `endsBy`. */
    amount: number;
    target: Target;
    /** Seconds per km (per 100 m for a swim), or the zone 1 to 5. */
    targetValue: number | null;
}

export interface Block { repeats: number; steps: Step[] }

export interface Session {
    id: string;
    name: string;
    sport: Sport;
    /** yyyy-MM-dd; null for a reusable session. */
    date: string | null;
    blocks: Block[];
}

export const listSessions = async () =>
    (await fetchFromServer<{ sessions: Session[] }>("cardio-sessions", "GET")).sessions;
export const saveSession = async ({ id, ...body }: Session) =>
    (await fetchFromServer<{ session: Session }>(`cardio-sessions/${id}`, "PUT", body)).session;
export const deleteSession = (id: string) => fetchFromServer<unknown>(`cardio-sessions/${id}`, "DELETE");
