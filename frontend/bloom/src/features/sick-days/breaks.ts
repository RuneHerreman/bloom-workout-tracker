import type { InjuryData } from "../injuries/api.ts";
import type { SickPeriodData } from "./api.ts";

/** A sick period or an injury, as one list. */
export type Break =
    | { kind: "sick"; id: string; start: string; end: string | null; period: SickPeriodData }
    | { kind: "injury"; id: string; start: string; end: string | null; injury: InjuryData };

/** How many of the earlier ones the card shows; the rest is behind "Show all". */
export const EARLIER_SHOWN = 3;

/** What's going on now, the latest to start first, and what's over, the latest to end first. Dates are yyyy-MM-dd, so they compare as text. */
export function breaksOf(periods: readonly SickPeriodData[], injuries: readonly InjuryData[]): { now: Break[]; earlier: Break[] } {
    const all: Break[] = [
        ...periods.map((period): Break => ({ kind: "sick", id: period.id, start: period.start, end: period.end, period })),
        ...injuries.map((injury): Break => ({ kind: "injury", id: injury.id, start: injury.start, end: injury.end, injury })),
    ].sort((a, b) => b.start.localeCompare(a.start));
    return {
        now: all.filter(b => b.end === null),
        earlier: all.filter(b => b.end !== null).sort((a, b) => b.end!.localeCompare(a.end!)),
    };
}
