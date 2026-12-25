import LoadFailed from "../../components/ui/LoadFailed.tsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Bike, Check, Dumbbell, Run, GitMerge, Inbox, Walk, Plus, Swim, X } from "../../components/icons/index.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import DataTable, { type Columns } from "../../components/ui/DataTable.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Menu from "../../components/ui/Menu.tsx";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../context/ToastContext.tsx";
import { acceptInboxActivity, dismissInboxActivity, getActivityInbox, mergeInboxActivity, reopenInboxActivity, type InboxActivityData } from "./api.ts";
import { sourceLabel, KIND_LABELS } from "./inboxFilters.ts";
import "../../assets/css/insights-shared.css";
import "./activity-inbox.css";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" });
const time = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
const kind = (a: InboxActivityData) => KIND_LABELS[a.category] ?? a.category;
const KIND_ICON: Record<string, React.ReactNode> = {
    running: <Run />, walking: <Walk />, cycling: <Bike />, swimming: <Swim />, strength: <Dumbbell />,
};

/** Workouts connected apps reported that wait for a decision: search, filter by kind and app, log or dismiss. */
function ActivityInboxPage() {
    const [items, setItems] = useState<InboxActivityData[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** A failure that belongs to one row (it can't be logged): shown on that row, not at the top of the page. */
    const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
    const { showToast } = useToast();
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
        const facts = [
            // Under a day heading the time is enough; sorted another way the row says its own day.
            grouped ? time(a.startedAt) : `${shortDay(a.startedAt)}, ${time(a.startedAt)}`,
            `${a.durationMinutes} min`,
            a.distanceKm > 0 && `${a.distanceKm.toLocaleString("en-GB", { maximumFractionDigits: 1 })} km`,
            a.avgHeartRate && `${a.avgHeartRate} bpm`,
        ].filter(Boolean).join(" · ");
        const failed = rowError?.id === a.id ? rowError.message : null;
        return (
            <div className="inbox-row">
                <span className="inbox-text">
                    <span className="inbox-name">{a.name}</span>
                    <span className="inbox-facts">{facts}</span>
                    <span className="inbox-facts">{`${a.exercise} · ${sourceLabel(a.source)}`}</span>
                    {o && <span className="inbox-overlap">{t("Same time as {name}, logged {value} {value2}", { name: o.name, value: shortDay(o.loggedAt), value2: time(o.loggedAt) })}</span>}
                    {failed && <span className="ui-field-hint error" role="alert">{failed}</span>}
                </span>
            </div>
        );
    }

    async function logOne(a: InboxActivityData) {
        let workoutId: string | null = null;
        await run([a.id], async x => { workoutId = await acceptInboxActivity(x.id); });
        if (workoutId) {
            const id: string = workoutId;
            showToast({ message: t("Logged {name}", { name: a.name }), actionLabel: t("View"), onAction: () => navigate(`/logbook/${id}`) });
        }
    }
    async function mergeOne(a: InboxActivityData, workoutId: string, name: string) {
        await run([a.id], x => mergeInboxActivity(x.id, workoutId));
        showToast({ message: t("Added to {name}", { name }), actionLabel: t("View"), onAction: () => navigate(`/logbook/${workoutId}`) });
    }

    const log = (ids: string[]) => run(ids, async a => { await acceptInboxActivity(a.id); });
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
                subtitle={items ? t("{count} from your connected apps", { count: all.length }) : undefined}
                back={{ to: "/logbook", label: t("Logbook") }}
            />
            <div className="page-body">
                {error && <div className="error-banner" role="alert">{error}</div>}
                {!items && failed && <LoadFailed onRetry={load}>{t("Couldn't load your workouts.")}</LoadFailed>}
                {!items && !failed && <div role="status" aria-label={t("Loading workouts")}><Skeleton height="20rem" radius="var(--radius-lg)" /></div>}
                {items && all.length === 0 && !error && (
                    <EmptyState variant="block" icon={<Inbox aria-hidden />} action={<Button to="/profile/connections">{t("Connected apps")}</Button>}>
                        {t("Nothing waiting. Workouts from connected apps you still have to decide on show up here.")}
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
                            search={t("Search workouts")}
                            facets={[{ column: "kind", label: t("Kind") }, { column: "source", label: t("App") }, { column: "route", label: t("Route") }, { column: "hr", label: t("Heart rate") }]}
                            renderRow={row}
                            rowLead={a => KIND_ICON[a.category] ?? <Activity />}
                            groupBy={{ column: "when", label: a => day(a.startedAt) }}
                            initialSort={[{ id: "when", desc: true }]}
                            pageSize={10}
                            bulkActions={(rows, clear) => <>
                                <Button variant="primary" icon={<Check aria-hidden />} disabled={busy} onClick={() => { void log(rows.map(a => a.id)); clear(); }}>{t("Log {count}", { count: rows.length })}</Button>
                                <Button variant="soft" icon={<X aria-hidden />} disabled={busy} onClick={() => { void dismiss(rows.map(a => a.id)); clear(); }}>{t("Dismiss {count}", { count: rows.length })}</Button>
                            </>}
                            actionsAlways
                            rowActions={a => {
                                const o = a.overlaps[0];
                                return <>
                                    {o
                                        ? <Button variant="soft" size="sm" icon={<GitMerge aria-hidden />} disabled={busy} onClick={() => mergeOne(a, o.workoutId, o.name)}>{t("Merge")}</Button>
                                        : <Button variant="soft" size="sm" icon={<Check aria-hidden />} disabled={busy} onClick={() => logOne(a)}>{t("Log")}</Button>}
                                    <Menu label={t("More for {name}", { name: a.name })} actions={[
                                        ...(o ? [{ label: t("Log as a new workout"), icon: <Plus size={16} />, onSelect: () => void logOne(a) }] : []),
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
