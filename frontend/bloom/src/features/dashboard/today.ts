import type { HealthData, ReadinessData, ReadinessSignalData } from "../health/api.ts";

/** The Today card's words (#79): what readiness (#88) and today's numbers say, and what's missing. */

const NAMES: Record<ReadinessSignalData["signal"], string> = { Hrv: "HRV", RestingHr: "resting heart rate", Sleep: "sleep" };

const list = (words: string[]) => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const hours = (minutes: number) => `${Math.floor(Math.round(minutes) / 60)} h ${String(Math.round(minutes) % 60).padStart(2, "0")} min`;

export const HEADLINES: Record<ReadinessData["state"], string> = {
    Normal: "Recovery looks normal",
    Reduced: "Recovery is a bit low",
    Low: "Recovery is low",
    Building: "Baseline still building",
    NoData: "No recovery data yet",
};

/** Why: what's off, in the server's words; with nothing off, one line instead of a sentence per signal. */
export function readinessReasons(r: ReadinessData): string[] {
    const notes = r.signals.flatMap(s => s.note ?? []);
    const reasons = r.state === "Normal"
        ? [`Nothing is off: ${list(r.signals.filter(s => s.state).map(s => NAMES[s.signal]))} compared with your own normal.`]
        : r.state === "NoData" && !r.signals.some(s => s.source)
            ? ["HRV, resting heart rate and sleep show up here once an app sends them."]
            : r.reasons;
    return [...reasons, ...notes];
}

export interface TodayFact { label: string; value: string | null; note: string }

const stateNote = (s: ReadinessSignalData) =>
    s.state ? { Below: "below normal", Within: "normal", Above: "above normal" }[s.state]
        : s.baseline === "Building" ? `baseline: day ${s.days} of 14` : "too few readings";

/**
 * Last night, HRV, resting heart rate and steps. HRV and heart rate are the 7-day means readiness judges; they need
 * readiness to be on. A value of null is missing, and the note says so. Until today's night is in (after midnight,
 * or before the watch synced), the night before stands in, as on the Sleep ring.
 */
export function todayFacts(day: HealthData | null, readiness: ReadinessData | null, before: HealthData | null = null): TodayFact[] {
    const signal = (key: ReadinessSignalData["signal"]) => readiness?.signals.find(s => s.signal === key);
    const facts: TodayFact[] = [];

    const sleep = signal("Sleep");
    const total = (d: HealthData | null) => d?.sleep.length ? d.sleep.reduce((sum, s) => sum + s.asleepMin, 0) : null;
    const tonight = total(day) ?? sleep?.latest ?? null;
    const asleep = tonight ?? total(before);
    facts.push({
        label: "Sleep", value: asleep == null ? null : hours(asleep),
        note: asleep == null ? "not in yet" : tonight == null ? "night before" : sleep?.state ? `week ${stateNote(sleep)}` : "last night",
    });

    for (const [key, unit] of [["Hrv", "ms"], ["RestingHr", "bpm"]] as const) {
        const s = signal(key);
        if (!s) continue;
        const value = s.weekMean ?? s.latest;
        facts.push({
            label: capital(NAMES[key]), value: value == null ? null : `${Math.round(value)} ${unit}`,
            note: s.source ? stateNote(s) : "no data",
        });
    }

    const steps = day?.activity.find(a => a.steps != null)?.steps ?? null;
    facts.push({ label: "Steps", value: steps == null ? null : steps.toLocaleString("en-GB"), note: steps == null ? "not in yet" : "so far" });
    return facts;
}

/** Nothing from any app: one line says so instead of four empty tiles. */
export const hasToday = (facts: TodayFact[]) => facts.some(f => f.value != null);
