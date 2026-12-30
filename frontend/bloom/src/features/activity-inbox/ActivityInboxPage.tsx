import LoadFailed from "../../components/ui/LoadFailed.tsx";
import { createElement, useCallback, useEffect, useMemo, useState } from "react";
import { Check, GitMerge, Walk, Plus, X } from "../../components/icons/index.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import DataTable, { type Columns } from "../../components/ui/DataTable.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Menu from "../../components/ui/Menu.tsx";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../context/ToastContext.tsx";
import { acceptInboxActivity, dismissInboxActivity, getActivityInbox, mergeInboxActivity, reopenInboxActivity, type InboxActivityData } from "./api.ts";
import { categoryIcon, categoryLabel, sourceLabel } from "./inboxFilters.ts";
import { useAskEveryday } from "./useAskEveryday.ts";
import type { WorkoutKind } from "../logbook/api.ts";
import { useBelow } from "../../hooks/useBelow.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import "../../assets/css/insights-shared.css";
import "./activity-inbox.css";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" });
const time = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
/** "29/12 16:35", with the year when it isn't this one. */
const stamp = (iso: string) => `${new Date(iso).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit", year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric" })} ${time(iso)}`;
const kind = (a: InboxActivityData) => categoryLabel(a.category);

/** The logged workout it ran at the same time as: "≈ Bike ride (29/12 16:35)"; a hover and a screen reader get the sentence. */
function Overlap({ name, loggedAt }: { name: string; loggedAt: string }) {
    const sentence = t("Same time as {name}, logged {value} {value2}", { name, value: shortDay(loggedAt), value2: time(loggedAt) });
    return (
        <span className="inbox-overlap" title={sentence}>
            <span className="sr-only">{sentence}</span>
            <span className="inbox-overlap-name" aria-hidden>≈ {name}</span>
            <span aria-hidden>({stamp(loggedAt)})</span>
        </span>
    );
}

/** Workouts connected apps reported that wait for a decision: search, filter by kind and app, log or dismiss. */
function ActivityInboxPage() {
    const [items, setItems] = useState<InboxActivityData[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** A failure that belongs to one row (it can't be logged): shown on that row, not at the top of the page. */
    const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
    const { showToast } = useToast();
    const everydayOn = useFeature("everydayActivity");
    /** A phone: the row's button is its icon, so it fits beside the words. */
    const phone = useBelow("sm");
    const askEveryday = useAskEveryday();
    const navigate = useNavigate();

    const [failed, setFailed] = useState(false);
    const load = useCallback(() => { getActivityInbox().then(entries => { setItems(entries); setFailed(false); }, () => setFailed(true)); }, []);
    useEffect(load, [load]);

    const all = useMemo(() => items ?? [], [items]);

    async function run(ids: string[], action: (a: InboxActivityData) => Promise<void>): Promise<string[]> {
        setBusy(true);
        setError(null);
        setRowError(null);
        const done: string[] = [];
        for (const id of ids) {
            const a = all.find(x => x.id === id);
            if (!a) continue;
            try {
                await action(a);
                done.push(id);
            } catch (e) {
                const message = (e as { error?: string })?.error ?? t("That didn't work for every workout. The rest are still here.");
                if (ids.length === 1) setRowError({ id, message }); else setError(message);
                break;
            }
        }
        setItems(cur => (cur ?? []).filter(a => !done.includes(a.id)));
        setBusy(false);
        return done;
    }

    // Columns only feed search, filters and the Sort menu; each row is drawn by `row` (a list, not a grid).
    const columns: Columns<InboxActivityData> = [
        { id: "name", accessorFn: a => a.name, header: t("Workout"), meta: { primary: true, sortLabels: [t("Name, A to Z"), t("Name, Z to A")] } },
        { id: "when", accessorFn: a => a.startedAt, header: t("When"), meta: { sortLabels: [t("Oldest first"), t("Newest first")] } },
        { id: "duration", accessorFn: a => a.durationMinutes, header: t("Duration"), meta: { sortLabels: [t("Shortest first"), t("Longest first")] } },
        { id: "kind", accessorFn: kind, header: t("Kind"), enableSorting: false, meta: { hidden: true } },
        { id: "source", accessorFn: a => sourceLabel(a.source), header: t("App"), enableSorting: false, meta: { hidden: true } },
        { id: "route", accessorFn: a => (a.hasRoute ? t("With route") : t("No route")), header: t("Route"), enableSorting: false, meta: { hidden: true } },
        { id: "hr", accessorFn: a => (a.avgHeartRate ? t("With heart rate") : t("No heart rate")), header: t("Heart rate"), enableSorting: false, meta: { hidden: true } },
    ];

    // Two lines like a training feed: the name, then when and the numbers. A third, quiet one when it ran at the same
    // time as a logged workout, which makes Merge the row's action instead of Log.
    function row(a: InboxActivityData, { grouped }: { grouped: boolean }) {
        const o = a.overlaps[0];
        // Wraps between facts, never inside one (\u00A0).
        const facts = [
            // Under a day heading the time is enough; sorted another way the row says its own day.
            grouped ? time(a.startedAt) : `${shortDay(a.startedAt)}, ${time(a.startedAt)}`,
            `${a.durationMinutes}\u00A0min`,
            a.distanceKm > 0 && `${a.distanceKm.toLocaleString("en-GB", { maximumFractionDigits: 1 })}\u00A0km`,
            a.avgHeartRate && `${a.avgHeartRate}\u00A0bpm`,
        ].filter(Boolean).join("\u00A0· ");
        const failed = rowError?.id === a.id ? rowError.message : null;
        return (
            <div className="inbox-row">
                <span className="inbox-text">
                    <span className="inbox-name">{a.name}</span>
                    <span className="inbox-facts">{facts}</span>
                    <span className="inbox-facts">{`${a.exercise} · ${sourceLabel(a.source)}`}</span>
                    {o && <Overlap name={o.name} loggedAt={o.loggedAt} />}
                    {failed && <span className="ui-field-hint error" role="alert">{failed}</span>}
                </span>
            </div>
        );
    }

    async function logOne(a: InboxActivityData, as: WorkoutKind = "Workout") {
        let workoutId: string | null = null;
        await run([a.id], async x => { workoutId = await acceptInboxActivity(x.id, as); });
        if (workoutId) {
            const id: string = workoutId;
            if (as === "Everyday" && await askEveryday()) return;
            showToast({ message: as === "Everyday" ? t("Logged {name} as everyday", { name: a.name }) : t("Logged {name}", { name: a.name }), actionLabel: t("View"), onAction: () => navigate(`/logbook/${id}`) });
        }
    }
    async function mergeOne(a: InboxActivityData, workoutId: string, name: string) {
        await run([a.id], x => mergeInboxActivity(x.id, workoutId));
        showToast({ message: t("Added to {name}", { name }), actionLabel: t("View"), onAction: () => navigate(`/logbook/${workoutId}`) });
    }

    async function log(ids: string[], as: WorkoutKind = "Workout") {
        const done = await run(ids, async a => { await acceptInboxActivity(a.id, as); });
        if (as === "Everyday" && done.length > 0) await askEveryday();
    }
    // Dismissing hides the rows at once; Undo brings back the ones that went.
    async function dismiss(ids: string[]) {
        const gone = all.filter(a => ids.includes(a.id));
        const done = await run(ids, a => dismissInboxActivity(a.id));
        const back = gone.filter(a => done.includes(a.id));
        if (back.length === 0) return;
        showToast({
            message: back.length === 1 ? t("Dismissed {name}", { name: back[0].name }) : t("Dismissed {count} workouts", { count: back.length }),
            actionLabel: t("Undo"),
            onAction: async () => {
                const restored = await Promise.all(back.map(a => reopenInboxActivity(a.id).then(() => a, () => null)));
                const ok = restored.filter((a): a is InboxActivityData => a !== null);
                setItems(cur => [...(cur ?? []), ...ok].sort((x, y) => y.startedAt.localeCompare(x.startedAt)));
                if (ok.length < back.length) setError(t("Some couldn't be brought back."));
            },
        });
    }

    return (
        <div className="insights-page inbox-page">
            <HeaderComponent
                title={t("Workouts waiting")}
                back={{ to: "/logbook", label: t("Logbook") }}
            />
            <div className="page-body">
                {error && <div className="error-banner" role="alert">{error}</div>}
                {!items && failed && <LoadFailed onRetry={load}>{t("Couldn't load your workouts.")}</LoadFailed>}
                {!items && !failed && <SkeletonRows count={5} height="4rem" label={t("Loading workouts")} />}
                {items && all.length === 0 && !error && (
                    <EmptyState ghost="rows" rows={4} action={<Button variant="soft" to="/profile/connections">{t("Connected apps")}</Button>}>
                        {t("Nothing waiting")}
                    </EmptyState>
                )}
                {all.length > 0 && (
                    <Card as="section" className="inbox-card">
                        <DataTable
                            label={t("Workouts waiting for a decision")}
                            noun={t("workouts")}
                            data={all}
                            getRowId={a => a.id}
                            columns={columns}
                            search={t("Search")}
                            facets={[{ column: "kind", label: t("Kind") }, { column: "source", label: t("App") }, { column: "route", label: t("Route") }, { column: "hr", label: t("Heart rate") }]}
                            renderRow={row}
                            rowLead={a => createElement(categoryIcon(a.category))}
                            groupBy={{ column: "when", label: a => day(a.startedAt) }}
                            initialSort={[{ id: "when", desc: true }]}
                            pageSize={10}
                            bulkActions={(rows, clear) => <>
                                <Button variant="primary" icon={<Check aria-hidden />} disabled={busy} onClick={() => { void log(rows.map(a => a.id)); clear(); }}>{t("Log {count}", { count: rows.length })}</Button>
                                <Button variant="soft" icon={<X aria-hidden />} disabled={busy} onClick={() => { void dismiss(rows.map(a => a.id)); clear(); }}>{t("Dismiss {count}", { count: rows.length })}</Button>
                                {everydayOn && <Menu actions={[
                                    { label: t("Log as everyday"), icon: <Walk size={16} />, disabled: busy, onSelect: () => { void log(rows.map(a => a.id), "Everyday"); clear(); } },
                                ]} />}
                            </>}
                            actionsAlways
                            rowActions={a => {
                                const o = a.overlaps[0];
                                return <>
                                    {o
                                        ? <Button variant="soft" size="sm" iconOnly={phone} icon={<GitMerge aria-hidden />} disabled={busy} onClick={() => mergeOne(a, o.workoutId, o.name)}>{t("Merge")}</Button>
                                        : <Button variant="soft" size="sm" iconOnly={phone} icon={<Check aria-hidden />} disabled={busy} onClick={() => logOne(a)}>{t("Log")}</Button>}
                                    <Menu label={t("More for {name}", { name: a.name })} actions={[
                                        ...(o ? [{ label: t("Log as a new workout"), icon: <Plus size={16} />, onSelect: () => void logOne(a) }] : []),
                                        ...(everydayOn ? [{ label: t("Log as everyday"), icon: <Walk size={16} />, onSelect: () => void logOne(a, "Everyday") }] : []),
                                        { label: t("Dismiss"), icon: <X size={16} />, danger: true, onSelect: () => void dismiss([a.id]) },
                                    ]} />
                                </>;
                            }}
                        />
                    </Card>
                )}
            </div>
        </div>
    );
}

export default ActivityInboxPage;
