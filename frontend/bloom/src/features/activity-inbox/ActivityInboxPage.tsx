import { useEffect, useMemo, useState } from "react";
import { Activity, Bike, Check, Dumbbell, Footprints, Inbox, PersonStanding, Waves, X } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import DataTable, { type Columns } from "../../components/ui/DataTable.tsx";
import Tooltip from "../../components/ui/Tooltip.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import { acceptInboxActivity, dismissInboxActivity, getActivityInbox, mergeInboxActivity, type InboxActivityData } from "./api.ts";
import { sourceLabel, KIND_LABELS } from "./inboxFilters.ts";
import "../../assets/css/insights-shared.css";
import "./activity-inbox.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const kind = (a: InboxActivityData) => KIND_LABELS[a.category] ?? a.category;
const KIND_ICON: Record<string, React.ReactNode> = {
    running: <Footprints />, walking: <PersonStanding />, cycling: <Bike />, swimming: <Waves />, strength: <Dumbbell />,
};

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

    // Columns only feed search, filters and the Sort menu; each row is drawn by `row` (a list, not a grid).
    const columns: Columns<InboxActivityData> = [
        { id: "name", accessorFn: a => a.name, header: "Workout", meta: { primary: true, sortLabels: ["Name, A to Z", "Name, Z to A"] } },
        { id: "when", accessorFn: a => a.startedAt, header: "When", meta: { sortLabels: ["Oldest first", "Newest first"] } },
        { id: "duration", accessorFn: a => a.durationMinutes, header: "Duration", meta: { sortLabels: ["Shortest first", "Longest first"] } },
        { id: "kind", accessorFn: kind, header: "Kind", enableSorting: false, meta: { hidden: true } },
        { id: "source", accessorFn: a => sourceLabel(a.source), header: "App", enableSorting: false, meta: { hidden: true } },
        { id: "route", accessorFn: a => (a.hasRoute ? "With route" : "No route"), header: "Route", enableSorting: false, meta: { hidden: true } },
        { id: "hr", accessorFn: a => (a.avgHeartRate ? "With heart rate" : "No heart rate"), header: "Heart rate", enableSorting: false, meta: { hidden: true } },
    ];

    function row(a: InboxActivityData) {
        const o = a.overlaps[0];
        const facts = [
            `${a.durationMinutes} min`,
            a.distanceKm > 0 && `${a.distanceKm.toLocaleString("en-GB", { maximumFractionDigits: 1 })} km`,
            a.avgHeartRate && `${a.avgHeartRate} bpm`,
            sourceLabel(a.source),
        ].filter(Boolean).join(" · ");
        return (
            <div className="inbox-row">
                <span className="inbox-text">
                    <span className="inbox-name">{a.name} <span className="inbox-time">{time(a.startedAt)}</span></span>
                    <span className="inbox-facts">{facts}</span>
                    {o && (
                        <span className="inbox-overlap">
                            <span className="inbox-overlap-dot" aria-hidden />Matches {o.name} at {time(o.loggedAt)}
                            <Tooltip text={`Adds this activity's heart rate and time to ${o.name}; no second workout`}>
                                <Button variant="link" size="sm" disabled={busy} onClick={() => run([a.id], x => mergeInboxActivity(x.id, o.workoutId))}>Merge</Button>
                            </Tooltip>
                        </span>
                    )}
                </span>
            </div>
        );
    }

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
                            facets={[{ column: "kind", label: "Kind" }, { column: "source", label: "App" }, { column: "route", label: "Route" }, { column: "hr", label: "Heart rate" }]}
                            renderRow={row}
                            rowLead={a => KIND_ICON[a.category] ?? <Activity />}
                            groupBy={{ column: "when", label: a => day(a.startedAt) }}
                            initialSort={[{ id: "when", desc: true }]}
                            pageSize={10}
                            bulkActions={(rows, clear) => <>
                                <Button size="sm" variant="soft" icon={<Check aria-hidden />} disabled={busy} onClick={() => { void log(rows.map(a => a.id)); clear(); }}>Log {rows.length}</Button>
                                <Button size="sm" variant="ghost" icon={<X aria-hidden />} disabled={busy} onClick={() => { void dismiss(rows.map(a => a.id)); clear(); }}>Dismiss {rows.length}</Button>
                            </>}
                            actionsAlways
                            rowActions={a => <>
                                <Button variant="soft" size="sm" icon={<Check aria-hidden />} disabled={busy} onClick={() => log([a.id])}>Log</Button>
                                <Button variant="ghost" size="sm" iconOnly label={`Dismiss ${a.name}`} icon={<X aria-hidden />} disabled={busy} onClick={() => dismiss([a.id])} />
                            </>}
                        />
                    </Card>
                )}
            </div>
        </div>
    );
}

export default ActivityInboxPage;
