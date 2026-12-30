import { useSyncExternalStore } from "react";
import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { offlineCache } from "../../offline/offlineCache.ts";
import { useLoad } from "../insights/metric/useLoad.ts";

export interface SickPeriodData {
    id: string;
    /** The first sick day (yyyy-MM-dd). */
    start: string;
    /** The last sick day; null = still going. */
    end: string | null;
}

export interface GetSickPeriodsOutput { periods: SickPeriodData[] }
export interface SaveSickPeriodOutput { period: SickPeriodData }
export interface EndSickPeriodOutput { period: SickPeriodData }

export interface SickPeriodBody { start: string; end?: string | null }

export type ProgramReturnChoice = "ContinueWhereLeftOff" | "RepeatLastWeek" | "CurrentWeek";

/** `week` is the program's week, from 1; null = the program is over by then. */
export interface SickReturnOptionData { choice: ProgramReturnChoice; week: number | null }

export interface SickReturnProgramData {
    name: string;
    weeks: number;
    /** The Monday the choice counts from. */
    from: string;
    options: SickReturnOptionData[];
}

/** `program` is null when there is nothing to choose. */
export interface GetSickReturnOutput { program: SickReturnProgramData | null }

export interface EndSickPeriodBody { lastDay: string; today: string; program?: ProgramReturnChoice | null }

export interface AnswerSickQuestionBody { today: string }

// What's on screen asks again after a write (`useLoad` keys on the version).
let version = 0;
const waiting = new Set<() => void>();
const subscribe = (f: () => void) => { waiting.add(f); return () => { waiting.delete(f); }; };
function changed<T>(value: T): T {
    version++;
    waiting.forEach(f => f());
    return value;
}

/** Goes up whenever sick days, or what was skipped for them, changed. */
export const useSickVersion = () => useSyncExternalStore(subscribe, () => version);

const getSickPeriods = async () =>
    (await offlineCache.withFallback("sick-periods", () => fetchFromServer<GetSickPeriodsOutput>("sick-periods", "GET"))).periods;

const NONE: SickPeriodData[] = [];

/** Every sick period, the latest first; none while they load, and with Sick days switched off. */
export function useSickPeriods(): SickPeriodData[] {
    const on = useFeature("sickDays");
    const v = useSickVersion();
    const { data } = useLoad(on ? `sick-periods:${v}` : null, getSickPeriods, undefined, true);
    return on ? data ?? NONE : NONE;
}

export async function saveSickPeriod(id: string | null, body: SickPeriodBody): Promise<SickPeriodData> {
    return changed((await fetchFromServer<SaveSickPeriodOutput>(id ? `sick-periods/${id}` : "sick-periods", id ? "PUT" : "POST", body)).period);
}

export async function deleteSickPeriod(id: string): Promise<void> {
    await fetchFromServer<void>(`sick-periods/${id}`, "DELETE");
    changed(null);
}

export async function getSickReturn(id: string, lastDay: string, today: string): Promise<SickReturnProgramData | null> {
    return (await fetchFromServer<GetSickReturnOutput>(`sick-periods/${id}/return?lastDay=${lastDay}&today=${today}`, "GET")).program;
}

export async function endSickPeriod(id: string, body: EndSickPeriodBody): Promise<SickPeriodData> {
    return changed((await fetchFromServer<EndSickPeriodOutput>(`sick-periods/${id}/end`, "POST", body)).period);
}

export async function answerSickQuestion(today: string): Promise<void> {
    await fetchFromServer<void>("sick-periods/question", "PUT", { today } satisfies AnswerSickQuestionBody);
    changed(null);
}

/** Call after the program changed because of sick days. */
export const forgetSkipped = () => changed(null);
