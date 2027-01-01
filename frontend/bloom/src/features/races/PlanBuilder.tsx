import { useMemo, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import ChoiceList from "../../components/ui/ChoiceList.tsx";
import FilterMenu from "../../components/ui/FilterMenu.tsx";
import DataTable, { type Columns } from "../../components/ui/DataTable.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import { isoDate, shiftDate } from "../food/timeline.ts";
import { isWorkout, type LoggedWorkout } from "../logbook/api.ts";
import { legExercises, liftingAdvice } from "../programs/lifting.ts";
import { WEEKDAYS } from "../programs/programMath.ts";
import type { ProgramData, ProgramDayData } from "../programs/types.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { createPlan, missingSports, sessionName } from "./createPlan.ts";
import LiftingNote from "./LiftingNote.tsx";
import { recentTraining, sportTotals } from "./raceMath.ts";
import { assignSessions, planSummary, planVersions, raceSports, weekdayOf, type PlanSport, type PlanVersion, type PlannedSession } from "./racePlan.ts";
import { raceDate } from "./raceText.ts";
import WeekBars from "./WeekBars.tsx";
import { locale, t, tn, weekdayName } from "../../i18n/index.ts";
import "../programs/programs.css";

const REST = "rest", CARDIO = "cardio";
const SPORT = { Run: t("Run"), Ride: t("Bike"), Swim: t("Swim") };
const isStrength = (template: WorkoutTemplate) => template.exercises.length > 0 && template.exercises.every(e => e.sets.every(s => s.type !== "Cardio"));

interface SportSum { sport: PlanSport; now: number; first: number; peak: number; longest: number }
const SPORT_COLUMNS: Columns<SportSum> = [
    { id: "sport", header: t("km"), accessorFn: r => SPORT[r.sport], enableSorting: false, meta: { primary: true } },
    { id: "now", header: t("Now"), accessorFn: r => r.now, enableSorting: false, meta: { align: "end" } },
    { id: "first", header: t("First"), accessorFn: r => r.first, enableSorting: false, meta: { align: "end" } },
    { id: "peak", header: t("Biggest"), accessorFn: r => r.peak, enableSorting: false, meta: { align: "end" } },
    { id: "longest", header: t("Longest"), accessorFn: r => r.longest, enableSorting: false, meta: { align: "end" } },
];

/** The days to start from: the lifting of the program that runs now, and the weekdays cardio was done on lately (or the other days, up to what the race needs). */
function usualDays(race: Race, running: ProgramData | null, templates: WorkoutTemplate[], logs: LoggedWorkout[], sports: ReadonlyMap<string, string>, today: string): Record<string, string> {
    const days: Record<string, string> = {};
    for (const d of running?.days ?? []) if (templates.some(entry => entry.id === d.templateId && isStrength(entry))) days[d.weekday] = d.templateId;
    const since = shiftDate(today, -42), count = new Map<string, number>();
    for (const log of logs.filter(isWorkout)) {
        const on = isoDate(new Date(log.loggedAt));
        if (on > since && on <= today && sportTotals(log, sports).size) count.set(weekdayOf(on), (count.get(weekdayOf(on)) ?? 0) + 1);
    }
    const wanted = race.sport === "Triathlon" ? 6 : 4;
    const spread = ["Sunday", "Tuesday", "Thursday", "Saturday", "Monday", "Friday", "Wednesday"];
    const habit = [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([day]) => day);
    for (const day of [...habit, ...spread]) {
        if (Object.values(days).filter(v => v === CARDIO).length >= wanted) break;
        if (!days[day]) days[day] = CARDIO;
    }
    return days;
}

/** A plan from what you do now, counted back from race day: pick the days, see the weeks, start. */
export default function PlanBuilder({ race, races, running, templates, exercises, logs, today, rehearse, onDone, onClose }: {
    race: Race;
    races: Race[];
    /** The program that runs now: this one takes its place. */
    running: ProgramData | null;
    templates: WorkoutTemplate[];
    exercises: Exercise[];
    logs: LoggedWorkout[];
    today: string;
    rehearse: boolean;
    onDone: (program: ProgramData) => Promise<void>;
    onClose: () => void;
}) {
    const sports = useMemo(() => new Map(exercises.flatMap(e => e.discipline ? [[e.id, e.discipline] as const] : [])), [exercises]);
    const recent = useMemo(() => recentTraining(logs, sports, today), [logs, sports, today]);
    const legs = useMemo(() => legExercises(exercises), [exercises]);
    const byId = useMemo(() => new Map(templates.map(entry => [entry.id, entry])), [templates]);
    const [days, setDays] = useState<Record<string, string>>(() => usualDays(race, running, templates, logs, sports, today));
    const [lighter, setLighter] = useState<ReadonlySet<string>>(new Set());
    const [left, setLeft] = useState(false);
    const [picked, setPicked] = useState<PlanVersion["kind"] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const cardioDays = WEEKDAYS.filter(w => days[w] === CARDIO);
    const sessions = useMemo(() => assignSessions(WEEKDAYS.filter(w => days[w] === CARDIO), race, recent), [days, race, recent]);
    const versions = useMemo(() => sessions.length ? planVersions({ race, today, recent, sessions, others: races }) : [], [race, races, today, recent, sessions]);
    const version = versions.find(v => v.kind === picked) ?? versions[0];
    const lifting: ProgramDayData[] = WEEKDAYS.flatMap(w => days[w] && days[w] !== CARDIO ? [{ weekday: w, templateId: days[w], longRun: false, fuelRehearsal: false, lighterLegs: lighter.has(w) }] : []);
    const needed = race.sport === "Triathlon" ? 3 : 2;
    const enough = cardioDays.length >= needed;
    const missing = missingSports(sessions, exercises, logs);

    // Held against the plan as it would be: the long and interval days are the hard ones.
    const stand = (s: PlannedSession): ProgramDayData => ({ weekday: s.weekday, templateId: `plan:${s.kind}`, longRun: s.kind === "long" && s.sport !== "Swim", fuelRehearsal: false, lighterLegs: false });
    const cardioSet = { type: "Cardio" } as WorkoutTemplate["exercises"][number]["sets"][number];
    const shape = (id: string, sets: number) => [id, { id, name: "", userId: "", exercises: [{ exerciseId: id, order: 1, sets: Array.from({ length: sets }, () => cardioSet) }] }] as [string, WorkoutTemplate];
    const advice = left ? null : liftingAdvice([...lifting, ...sessions.map(stand)], new Map([...byId, shape("plan:easy", 1), shape("plan:long", 1), shape("plan:intervals", 2)]), legs);

    const label = (v: PlanVersion) => {
        const main = raceSports(race).at(-1)!.sport, sum = planSummary(v.weeks, sessions, main);
        const range = t("{from} to {to} km a week, longest {longest} km", { from: sum.first, to: sum.peak, longest: sum.longest });
        return v.kind === "squeezed" ? t("From your level: {range}", { range }) : t("Join the full plan partway: {range}", { range });
    };
    const sums: SportSum[] = version && enough ? raceSports(race).filter(s => sessions.some(x => x.sport === s.sport)).map(({ sport }) => ({ sport, now: Math.round(recent[sport].weekKm * 10) / 10, ...planSummary(version.weeks, sessions, sport) })) : [];
    const inBetween = version ? races.filter(r => r.id !== race.id && r.date >= version.start && r.date < race.date) : [];
    const eased = [...new Set(inBetween.filter(r => r.effort === "AllOut").map(r => r.name))];

    async function save() {
        if (!version) return;
        setBusy(true);
        setError("");
        try { await onDone(await createPlan({ race, version, sessions, lifting, rehearse, templates, exercises, logs, today })); }
        catch (e) { setError((e as { error?: string })?.error ?? (e as Error)?.message ?? t("Couldn't save the plan, try again.")); setBusy(false); }
    }

    const options = [{ value: REST, label: t("Rest") }, { value: CARDIO, label: t("Cardio") }, ...templates.filter(isStrength).map(entry => ({ value: entry.id, label: entry.name }))];
    return (
        <Overlay title={t("Build a plan")} subtitle={`${race.name} · ${raceDate(race.date)}`} panelClassName="form-dialog" onClose={onClose}>
            <form className="race-form plan-builder" onSubmit={e => { e.preventDefault(); void save(); }}>
                <section aria-label={t("Your week")}>
                    <h3 className="ui-card-title">{t("Your week")}</h3>
                    <ul className="program-plan">
                        {WEEKDAYS.map((weekday, i) => {
                            const session = sessions.find(s => s.weekday === weekday), template = byId.get(days[weekday] ?? "");
                            return (
                                <li key={weekday}>
                                    <FilterMenu label={weekdayName(i)} single options={options} selected={[days[weekday] ?? REST]}
                                        onChange={v => { if (v[0]) setDays(d => ({ ...d, [weekday]: v[0] === REST ? "" : v[0]! })); }}
                                        trigger={{ className: `program-plan-day${session || template ? " is-training" : ""}`, content: <>
                                            <span className="program-plan-label"><span aria-hidden>{weekdayName(i, "short")}</span><span className="sr-only">{weekdayName(i)}</span></span>
                                            <span className="program-plan-name">{session ? sessionName(session) : template?.name ?? (days[weekday] === CARDIO ? t("Cardio") : t("Rest"))}</span>
                                        </> }} />
                                </li>
                            );
                        })}
                    </ul>
                </section>
                {!enough && <p className="ui-field-hint error" role="alert">{t("Pick at least {count} days of cardio.", { count: needed })}</p>}
                {enough && advice && (
                    <LiftingNote advice={advice} templates={byId} onDecline={() => setLeft(true)} onAccept={next => {
                        setDays(d => ({ ...d, ...Object.fromEntries(WEEKDAYS.filter(w => d[w] !== CARDIO).map(w => [w, next.find(x => x.weekday === w)?.templateId ?? ""])) }));
                        setLighter(new Set(next.filter(d => d.lighterLegs).map(d => d.weekday)));
                    }} />
                )}
                {enough && versions.length > 1 && (
                    <ChoiceList label={t("There's less time than the full plan takes")} value={version!.kind} onChange={setPicked} options={versions.map(v => ({ value: v.kind, label: label(v) }))} />
                )}
                {enough && version && (
                    <section aria-label={t("Weeks")}>
                        <div className="ui-card-title-row">
                            <h3 className="ui-card-title">{version.kind === "taper" ? t("Stay fit, then rest up") : tn(version.weeks.length, "{count} week", "{count} weeks")}</h3>
                            <InfoHint title={t("How the plan is made")}>{t("It starts from your last four weeks and grows by at most 10% a week, with an easier week every fourth. A long run is at most 10% longer than your longest of the last 30 days. The last week or two come down by half, so you start rested. General training guidance, not medical advice.")}</InfoHint>
                        </div>
                        <WeekBars version={version} sessions={sessions} races={inBetween} />
                        {raceSports(race).length > 1 ? <DataTable label={t("Each sport")} columns={SPORT_COLUMNS} data={sums} getRowId={r => r.sport} density="compact" /> : sums.map(r => (
                            <StatGrid key={r.sport} stats={[{ label: t("You do now"), value: r.now, unit: t("km a week") }, { label: t("First week"), value: r.first, unit: "km" },
                                { label: t("Biggest week"), value: r.peak, unit: "km" }, { label: t("Longest"), value: r.longest, unit: "km" }]} />
                        ))}
                        {eased.length > 0 && <p className="race-muted">{t("Easier weeks for {races}.", { races: new Intl.ListFormat(locale(), { type: "conjunction" }).format(eased) })}</p>}
                    </section>
                )}
                {missing.length > 0 && <p className="ui-field-hint error" role="alert">{t("There's no exercise to log {sport} under.", { sport: SPORT[missing[0]!] })}</p>}
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <SheetActions>
                    {running && <span className="race-muted">{t("Stops “{name}”", { name: running.name })}</span>}
                    <Button type="submit" variant="primary" busy={busy} disabled={!enough || !version || missing.length > 0}>
                        {version && version.start > today ? t("Start on {date}", { date: raceDate(version.start) }) : t("Start")}
                    </Button>
                </SheetActions>
            </form>
        </Overlay>
    );
}
