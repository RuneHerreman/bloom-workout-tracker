import { shiftDate, mondayOf } from "../food/timeline.ts";
import type { Race } from "../cardio-fuel/api.ts";
import type { PlannedSession, PlanSport, PlanVersion } from "./racePlan.ts";
import { t } from "../../i18n/index.ts";

/** About how long a kilometre takes, to add up three sports in one bar. */
const HOURS_PER_KM: Record<PlanSport, number> = { Run: 0.1, Ride: 0.04, Swim: 0.4 };

/** The plan's weeks as bars: how much each asks, easier ones lighter. Km for one sport, hours for a triathlon. */
export default function WeekBars({ version, sessions, races }: { version: PlanVersion; sessions: PlannedSession[]; races: Pick<Race, "date" | "name">[] }) {
    const mixed = new Set(sessions.map(s => s.sport)).size > 1;
    const sportOn = new Map(sessions.map(s => [s.weekday, s.sport]));
    const totals = version.weeks.map(w => (w.distances ?? []).reduce((n, d) => n + d.km * (mixed ? HOURS_PER_KM[sportOn.get(d.weekday)!] : 1), 0));
    const most = Math.max(...totals, 1);
    return (
        <ol className="plan-bars" aria-label={t("The weeks of the plan")}>
            {version.weeks.map((w, i) => {
                const from = shiftDate(mondayOf(version.start), 7 * i), to = shiftDate(from, 6);
                const value = Math.round(totals[i]! * (mixed ? 2 : 1)) / (mixed ? 2 : 1);
                const race = races.find(r => r.date >= from && r.date <= to);
                return (
                    <li key={i} className={w.deload ? "is-easy" : undefined} title={race?.name}>
                        <span className="plan-bar-value">{value}</span>
                        <span className="plan-bar" style={{ height: `${Math.max(0.25, totals[i]! / most * 6)}rem` }} aria-hidden />
                        <span className="plan-bar-week"><span className="sr-only">{t("Week")} </span>{i + 1}</span>
                    </li>
                );
            })}
            <li className="plan-bars-unit" aria-hidden>{mixed ? t("hours") : "km"}</li>
        </ol>
    );
}
