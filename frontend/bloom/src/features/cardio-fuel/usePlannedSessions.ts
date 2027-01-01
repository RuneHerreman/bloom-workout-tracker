import { useLoad } from "../insights/metric/useLoad.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { locale } from "../../i18n/index.ts";
import { localToday } from "../body/api.ts";
import { atTime, mondayOf, shiftDate } from "../food/timeline.ts";
import { getLogs } from "../logbook/api.ts";
import { getPrograms, getSessionPlans } from "../programs/api.ts";
import { activeProgram, adjustTemplate, dayOf, weekOf, weekSlots } from "../programs/programMath.ts";
import type { FuelSport } from "./fuelMath.ts";
import { sessionMinutes } from "./sessionMinutes.ts";

export interface PlannedSession { id: string; label: string; sport: FuelSport; minutes: number }

const DAYS_AHEAD = 6;
const MOST = 3;
/** Shorter ones need nothing but water. */
const MIN_MINUTES = 60;

async function load(): Promise<PlannedSession[]> {
    const program = activeProgram(await getPrograms());
    if (!program) return [];
    const today = localToday(), until = shiftDate(today, DAYS_AHEAD);
    const [plans, logs] = await Promise.all([getSessionPlans(), getLogs()]);
    return [...new Set([mondayOf(today), mondayOf(until)])]
        .flatMap(day => weekSlots(program, day, logs, today, plans))
        .filter(s => s.status === "planned" && s.date >= today && s.date <= until)
        .flatMap(slot => {
            const template = plans.templates.get(slot.templateId), week = weekOf(program, slot.plannedOn);
            if (!template || !week) return [];
            const { exercises } = adjustTemplate(template, week.plan, dayOf(program, slot.templateId, slot.date));
            const discipline = exercises.map(e => plans.sports.get(e.exerciseId)).find(d => d === "Run" || d === "Ride");
            const minutes = sessionMinutes(exercises, logs);
            if (!discipline || !minutes || minutes < MIN_MINUTES) return [];
            const weekday = atTime(slot.date, 12).toLocaleDateString(locale(), { weekday: "short" });
            return [{ id: slot.plannedOn, label: `${weekday} · ${template.name}`, sport: discipline === "Ride" ? "Cycling" as const : "Running" as const, minutes }];
        })
        .slice(0, MOST);
}

/** The runs and rides of an hour or more your program has in the next week; null until that's known. */
export function usePlannedSessions(): PlannedSession[] | null {
    const on = useFeature("programs");
    const sessions = useLoad(on ? `fuel-sessions:${localToday()}` : null, load);
    return sessions.loading ? null : sessions.data ?? [];
}
