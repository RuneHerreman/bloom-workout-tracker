import { useEffect, useMemo, useState } from "react";
import { Check, Inbox, X } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import DataTable, { Num, type Columns } from "../../components/ui/DataTable.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import { acceptInboxActivity, dismissInboxActivity, getActivityInbox, mergeInboxActivity, type InboxActivityData } from "./api.ts";
import { sourceLabel, KIND_LABELS } from "./inboxFilters.ts";
import "../../assets/css/insights-shared.css";
import "./activity-inbox.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const kind = (a: InboxActivityData) => KIND_LABELS[a.category] ?? a.category;

/** Workouts connected apps reported that wait for a decision: search, filter by kind and app, log or dismiss. */
function ActivityInboxPage() {
    const [items, setItems] = useState<InboxActivityData[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getActivityInbox().then(setItems).catch(() => { setItems([]); setError("Couldn't load your workouts."); });
    }, []);

    const all = useMemo(() => items ?? [], [items]);

    async function run(ids: string[], action: (a: InboxActivityData) => Promise<void>) {
        setBusy(true);
        setError(null);
        const done: string[] = [];
        for (const id of ids) {
            const a = all.find(x => x.id === id);
            if (!a) continue;
            try {
                await action(a);
                done.push(id);
            } catch (e) {
                setError((e as { error?: string })?.error ?? "That didn't work for every workout. The rest are still here.");
                break;
            }
        }
        setItems(cur => (cur ?? []).filter(a => !done.includes(a.id)));
        setBusy(false);
    }

    const columns: Columns<InboxActivityData> = [
        {
            id: "name", accessorFn: a => a.name, header: "Workout", meta: { primary: true },
            cell: ({ row: { original: a } }) => {
                const o = a.overlaps[0];
                return (
                    <>
                        <span className="inbox-name">{a.name}</span>
                        <span className="inbox-facts">{kind(a)} · {sourceLabel(a.source)}<span className="inbox-narrow"> · {day(a.startedAt)}, {a.durationMinutes} min</span></span>
                        {o && (
                            <span className="inbox-overlap">
                                <span className="inbox-overlap-dot" aria-hidden />Matches {o.name} at {time(o.loggedAt)}
                                <Button variant="link" size="sm" disabled={busy} onClick={() => run([a.id], x => mergeInboxActivity(x.id, o.workoutId))}>Merge</Button>
                            </span>
                        )}
                    </>
                );
            },
        },
        { id: "kind", accessorFn: kind, header: "Kind", meta: { hidden: true } },
        { id: "source", accessorFn: a => sourceLabel(a.source), header: "App", meta: { hidden: true } },
        { id: "when", accessorFn: a => a.startedAt, header: "When", meta: { hideBelow: "md", sub: a => time(a.startedAt) }, cell: ({ row }) => day(row.original.startedAt) },
        { id: "duration", accessorFn: a => a.durationMinutes, header: "Duration", meta: { align: "end", hideBelow: "md" }, cell: ({ row }) => <Num value={row.original.durationMinutes} unit="min" /> },
        { id: "distance", accessorFn: a => (a.distanceKm > 0 ? a.distanceKm : null), header: "Distance", meta: { align: "end", hideBelow: "md" },
            cell: ({ row: { original: a } }) => (a.distanceKm > 0 ? <Num value={a.distanceKm.toLocaleString("en-GB", { maximumFractionDigits: 1 })} unit="km" /> : null) },
        { id: "hr", accessorFn: a => a.avgHeartRate ?? null, header: "Avg HR", meta: { align: "end", hideBelow: "md" },
            cell: ({ row: { original: a } }) => (a.avgHeartRate ? <Num value={a.avgHeartRate} unit="bpm" /> : null) },
    ];

    const log = (ids: string[]) => run(ids, a => acceptInboxActivity(a.id));
    const dismiss = (ids: string[]) => run(ids, a => dismissInboxActivity(a.id));

    return (
        <div className="insights-page inbox-page">
            <HeaderComponent
                title="Workouts waiting"
                subtitle={items ? `${all.length} from your connected apps` : undefined}
                back={{ to: "/logbook", label: "Logbook" }}
            />
            <div className="inbox-body">
                {error && <div className="error-banner" role="alert">{error}</div>}
                {!items && <div role="status" aria-label="Loading workouts"><Skeleton height="20rem" radius="var(--widget-border-radius)" /></div>}
                {items && all.length === 0 && !error && (
                    <EmptyState variant="block" icon={<Inbox aria-hidden />} action={<Button to="/profile/connections">Connected apps</Button>}>
                        Nothing waiting. Workouts from connected apps you still have to decide on show up here.
                    </EmptyState>
                )}
                {all.length > 0 && (
                    <Card as="section" className="inbox-card">
                        <DataTable
                            label="Workouts waiting for a decision"
                            noun="workouts"
                            data={all}
                            getRowId={a => a.id}
                            columns={columns}
                            search="Search workouts"
                            facets={[{ column: "kind", label: "Kind" }, { column: "source", label: "App" }]}
                            initialSort={[{ id: "when", desc: true }]}
                            pageSize={10}
                            bulkActions={(rows, clear) => <>
                                <Button size="sm" variant="ghost" icon={<X aria-hidden />} disabled={busy} onClick={() => { void dismiss(rows.map(a => a.id)); clear(); }}>Dismiss</Button>
                                <Button size="sm" variant="soft" icon={<Check aria-hidden />} disabled={busy} onClick={() => { void log(rows.map(a => a.id)); clear(); }}>Log</Button>
                            </>}
                            actionsAlways
                            rowActions={a => <>
                                <Button variant="ghost" size="sm" iconOnly label={`Dismiss ${a.name}`} icon={<X aria-hidden />} disabled={busy} onClick={() => dismiss([a.id])} />
                                <Button variant="soft" size="sm" icon={<Check aria-hidden />} aria-label={`Log ${a.name}`} disabled={busy} onClick={() => log([a.id])}>Log</Button>
                            </>}
                        />
                    </Card>
                )}
            </div>
        </div>
    );
}

export default ActivityInboxPage;
