import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Pencil, Trash2 } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import Menu from "../../components/ui/Menu.tsx";
import MoreLink from "../../components/ui/MoreLink.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import StatGrid, { type Stat } from "../../components/ui/StatGrid.tsx";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { localToday } from "../body/api.ts";
import { deleteRace, saveRace, type Race } from "../cardio-fuel/api.ts";
import { RaceCheckIn } from "../cardio-fuel/FuelCheckIn.tsx";
import { formatMinutes } from "../cardio-fuel/duration.ts";
import { searchExercises, type Exercise } from "../exercises/api.ts";
import { isoDate, mondayOf } from "../food/timeline.ts";
import { getLogs, isWorkout, type LoggedWorkout } from "../logbook/api.ts";
import { getRacePredictionsOn, type RacePredictionsData } from "../predictions/api.ts";
import { getPrograms } from "../programs/api.ts";
import { activeProgram, weekOf } from "../programs/programMath.ts";
import { setRaceGoal } from "../programs/raceGoal.ts";
import type { ProgramData } from "../programs/types.ts";
import { getTemplates, type WorkoutTemplate } from "../templates/api.ts";
import PlanBuilder from "./PlanBuilder.tsx";
import RaceForm from "./RaceForm.tsx";
import RaceFuel from "./RaceFuel.tsx";
import RacePacing from "./RacePacing.tsx";
import ResultForm from "./ResultForm.tsx";
import { clock, clockDiff, earlierRaces, predictedSeconds, resultFromLogs, runMinutes, speedText } from "./raceMath.ts";
import { daysToGo, raceDate, raceDistance } from "./raceText.ts";
import { MIN_BUILD_WEEKS, raceSports, weeksBetween } from "./racePlan.ts";
import { useRaces } from "./useRaces.ts";
import { t } from "../../i18n/index.ts";
import "./races.css";

interface Around { programs: ProgramData[]; templates: WorkoutTemplate[]; logs: LoggedWorkout[]; exercises: Exercise[]; predictions: RacePredictionsData | null }
const FEEL = ["", t("Bad"), t("Hard"), t("OK"), t("Good"), t("Great")];

/** A triathlon's parts: how far, how long, how fast, and the time on the clock after each. With a result, what it was. */
function Legs({ race }: { race: Race }) {
    const r = race.result;
    const legs = [
        { label: t("Swim"), sport: "Swim" as const, km: race.swimKm, goal: (race.swimMinutes ?? 0) * 60, did: r?.swimSeconds },
        { label: t("Swim to bike"), sport: null, km: null, goal: (race.transition1Minutes ?? 0) * 60, did: r?.transition1Seconds },
        { label: t("Bike"), sport: "Ride" as const, km: race.bikeKm, goal: (race.bikeMinutes ?? 0) * 60, did: r?.bikeSeconds },
        { label: t("Bike to run"), sport: null, km: null, goal: (race.transition2Minutes ?? 0) * 60, did: r?.transition2Seconds },
        { label: t("Run"), sport: "Run" as const, km: race.runKm, goal: runMinutes(race) * 60, did: r?.runSeconds },
    ].filter(l => l.goal || l.did);
    return (
        <Card as="section" aria-label={t("Swim, bike, run")}>
            <CardHeader title={t("Swim, bike, run")} />
            <ListCard flat label={t("Swim, bike, run")}>
                {legs.map(l => {
                    const seconds = l.did ?? l.goal, speed = l.sport && l.km && seconds ? speedText(l.sport, l.km, seconds) : null;
                    return (
                        <ListCardItem key={l.label} trailing={<span className="race-leg-time">{clock(seconds)}{l.did != null && l.goal > 0 && <span className="race-muted">{clockDiff(l.did - l.goal)}</span>}</span>}>
                            <span className={l.sport ? "race-row-name" : "race-muted"}>{l.label}</span>
                            {speed && <span className="race-muted">{[`${l.km} km`, `${speed.value} ${speed.unit}`].join(" · ")}</span>}
                        </ListCardItem>
                    );
                })}
            </ListCard>
        </Card>
    );
}

function RaceContent({ id }: { id: string }) {
    const today = localToday();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const { fuel, setFuel, failed, retry } = useRaces();
    const fuelOn = cardioFuelOn(usePreferences().preferences);
    const programsOn = useFeature("programs"), goalsOn = useFeature("goals");
    const [around, setAround] = useState<Around | null>(null);
    const [editing, setEditing] = useState(false);
    const [resulting, setResulting] = useState(false);
    const [building, setBuilding] = useState(false);
    const anchor = useRef<HTMLElement | null>(null);
    const race = fuel?.races.find(r => r.id === id);
    const raceOn = race?.date;

    const load = useCallback(async (on: string): Promise<Around> => {
        const [programs, templates, logs, exercises, predictions] = await Promise.all([
            getPrograms().catch(() => []), getTemplates().catch(() => []), getLogs().catch(() => []), searchExercises().catch(() => []),
            // After the race: what was predicted before it, not with the race itself in it.
            getRacePredictionsOn(on < today ? on : today, on < today).catch(() => null),
        ]);
        return { programs, templates, logs, exercises, predictions };
    }, [today]);
    useEffect(() => { if (raceOn) void load(raceOn).then(setAround); }, [load, raceOn]);

    const back = { to: "/races", label: t("Races") };
    if (failed) return <div><PageHeader title={t("Race")} back={back} /><div className="page-body"><LoadFailed onRetry={retry}>{t("Couldn't load this race.")}</LoadFailed></div></div>;
    if (!fuel) return <div><PageHeader title={t("Race")} back={back} /><div className="page-body"><SkeletonRows count={3} height="10rem" gap="var(--grid-gap)" label={t("Loading")} /></div></div>;
    if (!race) return <div><PageHeader title={t("Race")} back={back} /><div className="page-body"><EmptyState variant="block" action={<Button variant="soft" to="/races">{t("All races")}</Button>}>{t("This race isn't there any more.")}</EmptyState></div></div>;

    const save = async (next: Race) => setFuel(await saveRace(next));
    const open = (from: HTMLElement, what: (on: boolean) => void) => { anchor.current = from; what(true); };
    const ahead = race.date > today, result = race.result;
    const tri = race.sport === "Triathlon", goal = race.minutes * 60;
    const predicted = race.sport === "Running" ? predictedSeconds(around?.predictions, race.distanceKm) : null;
    const speed = !tri && race.distanceKm ? speedText(race.sport === "Running" ? "Run" : "Ride", race.distanceKm, result?.seconds ?? goal) : null;
    const sports = new Map((around?.exercises ?? []).flatMap(e => e.discipline ? [[e.id, e.discipline] as const] : []));
    const day = (around?.logs ?? []).filter(l => isWorkout(l) && isoDate(new Date(l.loggedAt)) === race.date);
    const found = ahead ? null : resultFromLogs(race, around?.logs ?? [], sports);
    const plan = around?.programs.find(p => p.startDate && p.raceId === race.id) ?? null;
    const planWeek = plan && weekOf(plan, mondayOf(today < plan.startDate! ? plan.startDate! : today));
    const earlier = earlierRaces(race, fuel.races);
    const weeks = weeksBetween(today, race.date);

    const stats: Stat[] = result ? [
        { label: t("Time"), value: clock(result.seconds) },
        { label: t("Against your goal"), value: clockDiff(result.seconds - goal), note: clock(goal) },
        ...(predicted ? [{ label: t("Against the prediction"), value: clockDiff(result.seconds - predicted), note: clock(predicted) }] : []),
        ...(speed ? [{ label: race.sport === "Running" ? t("Pace") : t("Speed"), value: speed.value, unit: speed.unit }] : []),
        ...(result.feel ? [{ label: t("How it felt"), value: FEEL[result.feel] }] : []),
    ] : [
        { label: t("Goal time"), value: clock(goal) },
        ...(speed ? [{ label: race.sport === "Running" ? t("Pace") : t("Speed"), value: speed.value, unit: speed.unit }] : []),
        ...(predicted ? [{ label: t("Predicted now"), value: clock(predicted), note: predicted <= goal ? t("Faster than your goal") : t("{time} to gain", { time: clock(predicted - goal) }) }] : []),
    ];

    return (
        <div className="races-page race-page">
            <PageHeader title={race.name} back={back} subtitle={[raceDate(race.date), race.startTime.slice(0, 5), raceDistance(race)].filter(Boolean).join(" · ")}
                actions={<div className="header-action-group">
                    {result && <Button variant="soft" onClick={e => open(e.currentTarget as HTMLElement, setResulting)}>{t("Edit result")}</Button>}
                    <span ref={el => { if (el && !anchor.current) anchor.current = el; }}>
                        <Menu label={t("{name} actions", { name: race.name })} actions={[
                            { label: t("Edit"), icon: <Pencil size={16} />, onSelect: () => setEditing(true) },
                            { label: t("Delete"), icon: <Trash2 size={16} />, danger: true, onSelect: () => {
                                if (window.confirm(t("Delete “{name}”? A plan aimed at it goes on without it.", { name: race.name }))) void deleteRace(race.id).then(() => navigate("/races", { replace: true }), () => showToast({ message: t("Couldn't delete it, try again.") }));
                            } },
                        ]} />
                    </span>
                </div>} />
            <div className="page-body race-body">
                <div>
                    <Card as="section" aria-label={result ? t("Result") : t("Goal")}>
                        <CardHeader title={result ? t("Result") : race.date < today ? t("Goal") : daysToGo(race.date, today)} />
                        <StatGrid stats={stats} />
                    </Card>
                    {!ahead && !result && around && (
                        <Card as="section" className="race-ask" aria-label={t("How did it go?")}>
                            <CardHeader title={t("How did it go?")} subtitle={found ? t("{time} in your logbook", { time: clock(found.seconds) }) : undefined} />
                            <div className="plan-note-actions">
                                <Button variant={found ? "ghost" : "primary"} onClick={e => open(e.currentTarget as HTMLElement, setResulting)}>{found ? t("Change it") : t("Add your time")}</Button>
                                {found && <Button variant="primary" onClick={() => void save({ ...race, result: found }).catch(() => showToast({ message: t("Couldn't save, try again.") }))}>{t("That's it")}</Button>}
                            </div>
                        </Card>
                    )}
                    {programsOn && ahead && around && (
                        <Card as="section" aria-label={t("Training plan")}>
                            <CardHeader title={t("Training plan")} action={plan ? <MoreLink to="/programs">{t("This week")}</MoreLink> : undefined}
                                subtitle={plan ? (planWeek ? [t("Week {week}/{length}", { week: planWeek.number, length: plan.weeks.length }), planWeek.plan.deload ? t("Easier week") : "", planWeek.plan.cardioKm ? `${planWeek.plan.cardioKm} km` : ""].filter(Boolean).join(" · ") : plan.name)
                                    : weeks < MIN_BUILD_WEEKS ? t("Too close to get fitter: stay fit and start rested.") : t("From what you do now, back from race day.")} />
                            {!plan && (raceSports(race).length ? <div className="plan-note-actions"><Button variant="primary" onClick={() => setBuilding(true)}>{t("Build a plan")}</Button></div>
                                : <div className="plan-note-actions"><Button variant="soft" onClick={e => open(e.currentTarget as HTMLElement, setEditing)}>{t("Add the distances first")}</Button></div>)}
                        </Card>
                    )}
                    {tri && <Legs race={race} />}
                    {earlier.length > 0 && (
                        <Card as="section" aria-label={t("Earlier races")}>
                            <CardHeader title={t("Earlier races")} />
                            <ListCard flat label={t("Earlier races")}>
                                {earlier.map(r => (
                                    <ListCardItem key={r.id} to={`/races/${r.id}`} trailing={<span className="race-leg-time">{clock(r.result!.seconds)}{result && <span className="race-muted">{clockDiff(result.seconds - r.result!.seconds)}</span>}</span>}>
                                        <span className="race-row-name">{r.name}</span><span className="race-muted">{raceDate(r.date)}</span>
                                    </ListCardItem>
                                ))}
                            </ListCard>
                        </Card>
                    )}
                </div>
                <div>
                    <RacePacing race={race} onCourse={course => save({ ...race, course })} />
                    {fuelOn && race.date >= today && !result && <RaceFuel race={race} fuel={fuel} />}
                    {fuelOn && result && <RaceCheckIn race={race} fuel={fuel} onChange={setFuel} />}
                    {result?.workoutId && <MoreLink to={`/logbook/${result.workoutId}`}>{t("Open the workout")}</MoreLink>}
                </div>
            </div>
            {editing && <RaceForm race={race} anchor={anchor} onClose={() => setEditing(false)} onSave={save} />}
            {resulting && <ResultForm race={race} found={found} day={day} anchor={anchor} onClose={() => setResulting(false)} onSave={next => save({ ...race, result: next })} />}
            {building && around && (
                <PlanBuilder race={race} races={fuel.races} running={activeProgram(around.programs)} templates={around.templates} exercises={around.exercises} logs={around.logs} today={today}
                    rehearse={fuelOn && race.minutes >= 75} onClose={() => setBuilding(false)} onDone={async () => {
                        const goalSet = goalsOn ? await setRaceGoal(race, around.exercises, around.logs) : "none";
                        setBuilding(false);
                        setAround(await load(race.date));
                        showToast({ message: goalSet === "already" ? t("No goal set: you already run {km} km in under {time}.", { km: race.distanceKm!, time: formatMinutes(race.minutes) }) : t("Your plan is ready."),
                            actionLabel: t("See the plan"), onAction: () => navigate("/programs") });
                    }} />
            )}
        </div>
    );
}

export default function RacePage() {
    const { id = "" } = useParams();
    return useFeature("cardio") ? <RaceContent key={id} id={id} /> : <ModuleOffPage setting="cardio" title={t("Races")} />;
}
