import type { Race } from "../cardio-fuel/api.ts";
import { daysUntil } from "../programs/programMath.ts";
import { locale, t, tn } from "../../i18n/index.ts";

export const raceDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** "21.1 km", or a triathlon's "1.5 · 40 · 10 km". */
export const raceDistance = (r: Race) => r.sport === "Triathlon"
    ? (r.swimKm && r.bikeKm && r.runKm ? `${r.swimKm} · ${r.bikeKm} · ${r.runKm} km` : t("Triathlon")) : r.distanceKm ? `${r.distanceKm} km` : "";

/** "Today", "Tomorrow", "12 days". */
export function daysToGo(date: string, today: string): string {
    const days = daysUntil(date, today);
    return days === 0 ? t("Today") : days === 1 ? t("Tomorrow") : tn(days, "{count} day", "{count} days");
}
