import LoadFailed from "../../components/ui/LoadFailed.tsx";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { FileInput, Pencil, Play, Share2, StopCircle, Trash2 } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Menu, { type MenuAction } from "../../components/ui/Menu.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import HeaderAddButton from "../../components/general/HeaderAddButton.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { localToday } from "../body/api.ts";
import { searchExercises, type Exercise } from "../exercises/api.ts";
import PlanProposals from "../races/PlanProposals.tsx";
import { formatMinutes } from "../cardio-fuel/duration.ts";
import { forgetLogs, getLogs, type LoggedWorkout } from "../logbook/api.ts";
import { saveNewLog } from "../logbook/outbox.ts";
import { buildPreviousSetsLookup, planToExercises, resolveHints } from "../logbook/logbookUtils.ts";
import { atTime } from "../food/timeline.ts";
import { useNavigate } from "react-router-dom";
import { forgetSessionPlans, getTemplates, type GetSessionPlanOutput, type WorkoutTemplate } from "../templates/api.ts";
import { useFeature as useFeatureFlag } from "../../context/PreferencesContext.tsx";
import { getCardioFuel, type Race } from "../cardio-fuel/api.ts";
import { setRaceGoal } from "./raceGoal.ts";
import { sessionPlans, type SessionPlans } from "./sessionMatch.ts";
import { deleteProgram, getPrograms, linkProgramWorkout, moveProgramWorkout, saveProgram, setProgramStart } from "./api.ts";
import ProgramEditor from "./ProgramEditor.tsx";
import ProgramWeek from "./ProgramWeek.tsx";
import StartProgramDialog from "./StartProgramDialog.tsx";
import { activeProgram } from "./programMath.ts";
import { WEEKDAYS } from "./programMath.ts";
import { buildProgramFile, importProgram, readProgramFile, shareProgram, type SharedProgramBody } from "./share.ts";
import type { CreateProgramBody, ProgramData } from "./types.ts";
import "./programs.css";
import SheetActions from "../../components/ui/SheetActions.tsx";
import {t, tn} from "../../i18n/index.ts";
import { weekdayName } from "../../i18n/index.ts";

interface Loaded { programs: ProgramData[]; templates: WorkoutTemplate[]; logs: LoggedWorkout[]; races: Race[]; exercises: Exercise[]; plans: SessionPlans }

function ProgramsContent() {
    const today = localToday();
    const { showToast } = useToast();
    const cardio = useFeatureFlag("cardio");
    const goals = useFeatureFlag("goals");
    const [data, setData] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);
    /** The program being edited; "new" for a new one. */
    const [editing, setEditing] = useState<ProgramData | "new" | null>(null);
    const [starting, setStarting] = useState<ProgramData | null>(null);
    const [shared, setShared] = useState<{ body: SharedProgramBody | null; error: string | null } | null>(null);
    const [importing, setImporting] = useState(false);
    const list = useRef<HTMLDivElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    const navigate = useNavigate();
    /** "Log as planned": the day's plan saved as it is, its suggested weights as the weights lifted. */
    async function logPlanned(plan: GetSessionPlanOutput, date: string) {
        const exercises = resolveHints(planToExercises(plan, buildPreviousSetsLookup(data?.logs ?? [])));
        const loggedAt = date === today ? new Date().toISOString() : atTime(date, 18).toISOString();
        try {
            const result = await saveNewLog(plan.name, exercises, null, loggedAt, plan.templateId);
            forgetLogs();
            forgetSessionPlans();
            await load();
            const id = result.status === "synced" ? result.id : result.entry.clientId;
            showToast({
                message: result.status === "synced" ? t("“{name}” saved to your logbook", { name: plan.name })
                    : t("“{name}” saved on this device. It syncs when you're back online.", { name: plan.name }),
                actionLabel: t("Edit"), onAction: () => navigate(`/logbook/${id}`),
            });
        } catch (e) {
            showToast({ message: (e as Error).message });
        }
    }

    const load = useCallback(() => Promise.all([
        getPrograms(), getTemplates(), getLogs(),
        cardio ? getCardioFuel().then(f => f.races, () => []) : Promise.resolve([]), searchExercises().catch(() => []),
    ]).then(([programs, templates, logs, races, exercises]) => setData({ programs, templates, logs, races, exercises, plans: sessionPlans(templates, exercises) }))
        .catch(() => setError(t("Couldn't load your programs."))), [cardio]);
    useEffect(() => { void load(); }, [load]);

    /** A change, then the server's answer: starting one program stops another, so reload all. */
    async function change(action: () => Promise<unknown>) {
        setError(null);
        try {
            await action();
            await load();
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("That didn't work, try again."));
        }
    }

    async function save(body: CreateProgramBody) {
        await saveProgram(editing === "new" || !editing ? null : editing.id, body);
        await load();
        setEditing(null);
        showToast({ message: t("Saved “{name}”", { name: body.name }) });
    }

    async function share(program: ProgramData) {
        try {
            const exercises = Object.fromEntries((await searchExercises()).map(e => [e.id, e]));
            const result = await shareProgram(buildProgramFile(program, data!.templates, exercises));
            if (result === "downloaded") showToast({ message: t("Saved “{name}” as a file to send", { name: program.name }) });
        } catch (e) {
            showToast({ message: (e as Error).message });
        }
    }

    async function confirmImport() {
        if (!shared?.body) return;
        setImporting(true);
        try {
            const program = await importProgram(shared.body);
            setShared(null);
            await load();
            showToast({ message: t("Imported “{name}”", { name: program.name }) });
        } catch (e) {
            setShared({ body: null, error: (e as Error).message ?? (e as { error?: string }).error ?? t("Couldn't import that file.") });
        } finally {
            setImporting(false);
        }
    }

    /** The goal for the race: its countdown and predicted time. None for a race that isn't a run or has no distance. */
    async function startRaceGoal(race: Race) {
        const outcome = await setRaceGoal(race, await searchExercises(), data?.logs ?? []);
        // The plan did start. Faster already is the one refusal the user can do something about: aim for a better time.
        if (outcome === "already" || outcome === "failed") showToast({
            message: outcome === "already" ? t("No goal set: you already run {km} km in under {time}.", { km: race.distanceKm!, time: formatMinutes(race.minutes) })
                : t("The plan started, but its goal couldn't be saved."),
            ...(outcome === "already" && { actionLabel: t("Change race"), onAction: () => navigate(`/races/${race.id}`) }),
        });
    }

    function actionsFor(p: ProgramData): MenuAction[] {
        return [
            p.startDate
                ? { label: t("Stop"), icon: <StopCircle size={16} />, onSelect: () => void change(() => setProgramStart(p.id, { startDate: null, repeats: false })) }
                : { label: t("Start"), icon: <Play size={16} />, onSelect: () => setStarting(p) },
            { label: t("Edit"), icon: <Pencil size={16} />, onSelect: () => setEditing(p) },
            { label: t("Share"), icon: <Share2 size={16} />, onSelect: () => void share(p) },
            { label: t("Delete"), icon: <Trash2 size={16} />, danger: true, onSelect: () => { if (window.confirm(t("Delete “{name}”? Your templates and workouts stay.", { name: p.name }))) void change(() => deleteProgram(p.id)); } },
        ];
    }

    const running = data && activeProgram(data.programs);
    const others = data?.programs.filter(p => p !== running) ?? [];

    return (
        <div className="programs-page">
            <HeaderComponent title={t("Programs")} action={
                <div className="header-action-group">
                    <Menu label={t("Program actions")} actions={[
                        { label: t("Import program"), icon: <FileInput size={16} />, onSelect: () => fileRef.current?.click() },
                    ]} />
                    <HeaderAddButton label={t("New program")} onClick={() => setEditing("new")} disabled={!data || !!editing} />
                </div>
            } />
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) readProgramFile(file).then(body => setShared({ body, error: null }), err => setShared({ body: null, error: (err as Error).message }));
            }} />
            <div className="page-body sections programs-body" ref={list}>
                {error && (data ? <p className="ui-field-hint error" role="alert">{error}</p>
                    : <LoadFailed onRetry={() => { setError(null); void load(); }}>{error}</LoadFailed>)}
                {!data && !error && <SkeletonRows count={3} height="7rem" gap="var(--grid-gap)" label={t("Loading")} />}
                {data && editing && (
                    <ProgramEditor program={editing === "new" ? null : editing} templates={data.templates} onSave={save} onCancel={() => setEditing(null)} />
                )}
                {data && !editing && running && (
                    <ProgramWeek key={`${running.id}-${running.startDate}`} program={running} templates={data.templates} cardio={cardio} race={data.races.find(r => r.id === running.raceId) ?? null} logs={data.logs} plans={data.plans} today={today}
                        proposals={cardio && <PlanProposals program={running} race={data.races.find(r => r.id === running.raceId) ?? null} logs={data.logs} exercises={data.exercises} plans={data.plans} today={today}
                            onChange={body => change(() => saveProgram(running.id, body))} onSkip={plannedOn => void change(() => moveProgramWorkout(running.id, plannedOn, { to: null }))} />}
                        actions={actionsFor(running)} onMove={(plannedOn, to) => void change(() => moveProgramWorkout(running.id, plannedOn, { to }))}
                        onLink={(plannedOn, workoutId) => void change(() => linkProgramWorkout(running.id, plannedOn, { workoutId }))}
                        onLogPlanned={logPlanned} />
                )}
                {data && !editing && data.programs.length === 0 && (
                    <EmptyState ghost="rows" rows={4} action={<Button variant="soft" onClick={() => setEditing("new")}>{t("New program")}</Button>}>
                        {t("No programs yet")}
                    </EmptyState>
                )}
                {data && !editing && others.length > 0 && (
                    <section className="program-list" aria-label={running ? t("Other programs") : t("Programs")}>
                        {running && <SectionHeader title={t("Other programs")} />}
                        {others.map(p => (
                            <Card as="article" key={p.id} className="program-card">
                                <div>
                                    <h3 className="ui-card-title">{p.name}</h3>
                                    <p className="program-muted">{t("{value} · {value2} a week", { value: tn(p.weeks.length, "{count} week", "{count} weeks"), value2: tn(p.days.length, "{count} day", "{count} days") })}</p>
                                </div>
                                <Button size="sm" variant="soft" icon={<Play aria-hidden />} onClick={() => setStarting(p)}>{t("Start")}</Button>
                                <Menu label={t("{name} actions", { name: p.name })} actions={actionsFor(p).slice(1)} />
                            </Card>
                        ))}
                    </section>
                )}
            </div>
            {starting && (
                <StartProgramDialog name={starting.name} today={today} anchor={list} replaces={running && running.id !== starting.id ? running.name : null} races={data?.races}
                    onClose={() => setStarting(null)}
                    onStart={(startDate, repeats, race) => { const id = starting.id; setStarting(null); void change(async () => {
                        await setProgramStart(id, { startDate, repeats, raceId: race?.id ?? null });
                        if (race && goals) await startRaceGoal(race);
                    }); }} />
            )}
            {shared && (
                <Overlay title={t("Import program")} subtitle={shared.body?.name} onClose={() => setShared(null)}>
                    <div className="program-import">
                        {shared.error && <div className="error-banner" role="alert">{shared.error}</div>}
                        {shared.body && (
                            <>
                                <p className="program-muted">{t("{value} · {value2} a week", { value: tn(shared.body.weeks.length, "{count} week", "{count} weeks"), value2: tn(shared.body.days.length, "{count} day", "{count} days") })}</p>
                                <ul className="program-import-days">
                                    {shared.body.days.map(d => (
                                        <li key={d.weekday}><span>{weekdayName((WEEKDAYS as readonly string[]).indexOf(d.weekday))}</span><span>{shared.body!.templates[d.template]?.name ?? "?"}</span></li>
                                    ))}
                                </ul>
                                <p className="program-muted">{t("Adds {value} to yours, as copies.", { value: tn(shared.body.templates.length, "{count} template", "{count} templates") })}</p>
                            </>
                        )}
                        <SheetActions>
                            {shared.body && <Button variant="primary" busy={importing} onClick={() => void confirmImport()}>{t("Import")}</Button>}
                        </SheetActions>
                    </div>
                </Overlay>
            )}
        </div>
    );
}

export default function ProgramsPage() {
    return useFeature("programs") ? <ProgramsContent /> : <ModuleOffPage setting="programs" title={t("Programs")} />;
}
