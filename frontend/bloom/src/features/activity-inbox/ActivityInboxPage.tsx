import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ListChecks, SlidersHorizontal, X } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { acceptInboxActivity, dismissInboxActivity, getActivityInbox, mergeInboxActivity, type InboxActivityData } from "./api.ts";
import { NO_FILTERS, activeCount, matches, sourceLabel, toggle, KIND_LABELS, type InboxFilters } from "./inboxFilters.ts";
import InboxFilterSheet from "./InboxFilterSheet.tsx";
import "../../assets/css/insights-shared.css";
import "./activity-inbox.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function facts(a: InboxActivityData): string {
    const parts = [`${day(a.startedAt)}, ${time(a.startedAt)}`, `${a.durationMinutes} min`];
    if (a.distanceKm > 0) parts.push(`${a.distanceKm.toLocaleString("en-GB", { maximumFractionDigits: 1 })} km`);
    if (a.avgHeartRate) parts.push(`${a.avgHeartRate} bpm`);
    return parts.join(" · ");
}

/** Workouts connected apps reported that wait for a decision. */
function ActivityInboxPage() {
    const [items, setItems] = useState<InboxActivityData[] | null>(null);
    const [filters, setFilters] = useState<InboxFilters>(NO_FILTERS);
    const [filtering, setFiltering] = useState(false);
    const [selecting, setSelecting] = useState(false);
    const [picked, setPicked] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const filterButton = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        getActivityInbox().then(setItems).catch(() => { setItems([]); setError("Couldn't load your workouts."); });
    }, []);

    const all = useMemo(() => items ?? [], [items]);
    const shown = useMemo(() => all.filter(a => matches(a, filters)), [all, filters]);
    const pickedShown = picked.filter(id => shown.some(a => a.id === id));
    const on = activeCount(filters);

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
        setPicked(cur => cur.filter(id => !done.includes(id)));
        setBusy(false);
    }

    const log = (ids: string[]) => run(ids, a => acceptInboxActivity(a.id));
    const dismiss = (ids: string[]) => run(ids, a => dismissInboxActivity(a.id));
    const stopSelecting = () => { setSelecting(false); setPicked([]); };

    return (
        <div className="insights-page inbox-page">
            <HeaderComponent
                title="Workouts waiting"
                subtitle={items ? `${all.length} from your connected apps` : undefined}
                back={{ to: "/logbook", label: "Logbook" }}
                action={all.length > 0 && (
                    <div className="header-action-group">
                        <button type="button" className={`header-icon-btn${selecting ? " active" : ""}`} aria-label="Select workouts" aria-pressed={selecting}
                            title="Select workouts" onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
                            <ListChecks size={15} aria-hidden />
                        </button>
                        <button ref={filterButton} type="button" className="header-icon-btn" aria-label={on > 0 ? `Filters, ${on} on` : "Filters"} title="Filters"
                            aria-expanded={filtering} onClick={() => setFiltering(f => !f)}>
                            <SlidersHorizontal size={15} aria-hidden />
                            {on > 0 && <span className="inbox-dot" aria-hidden />}
                        </button>
                    </div>
                )}
            />
            <div className="inbox-body">
                {error && <div className="error-banner" role="alert">{error}</div>}
                {!items && <div role="status" aria-label="Loading workouts"><Skeleton height="5rem" radius="var(--widget-border-radius)" /></div>}
                {items && all.length === 0 && !error && (
                    <p className="inbox-empty">Nothing is waiting. Workouts from connected apps that need your decision show up here.</p>
                )}

                {selecting && (
                    <div className="inbox-selection" role="group" aria-label="Selected workouts">
                        <label className="inbox-select-all">
                            <input type="checkbox" checked={shown.length > 0 && pickedShown.length === shown.length}
                                onChange={e => setPicked(e.target.checked ? shown.map(a => a.id) : [])} />
                            {pickedShown.length > 0 ? `${pickedShown.length} selected` : "Select all"}
                        </label>
                        <button type="button" className="inbox-text-btn" disabled={busy || pickedShown.length === 0} onClick={() => log(pickedShown)}>Log</button>
                        <button type="button" className="inbox-text-btn" disabled={busy || pickedShown.length === 0} onClick={() => dismiss(pickedShown)}>Dismiss</button>
                    </div>
                )}

                {all.length > 0 && shown.length === 0 && (
                    <p className="inbox-empty">No workout matches these filters. <button type="button" className="inbox-text-btn" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button></p>
                )}

                {shown.length > 0 && (
                    <ListCard label="Workouts waiting for a decision">
                        {shown.map(a => (
                            <ListCardItem key={a.id}
                                leading={selecting ? (
                                    <input type="checkbox" aria-label={`Select ${a.name}`} checked={picked.includes(a.id)} onChange={() => setPicked(toggle(picked, a.id))} />
                                ) : undefined}
                                actions={!selecting && (
                                    <>
                                        <button type="button" className="icon-btn" aria-label={`Log ${a.name}`} title="Log it" disabled={busy} onClick={() => log([a.id])}><Check size={16} aria-hidden /></button>
                                        <button type="button" className="icon-btn" aria-label={`Dismiss ${a.name}`} title="Dismiss" disabled={busy} onClick={() => dismiss([a.id])}><X size={16} aria-hidden /></button>
                                    </>
                                )}>
                                <span className="inbox-name">{a.name}</span>
                                <span className="inbox-facts">{facts(a)}</span>
                                <span className="inbox-facts">{KIND_LABELS[a.category] ?? a.category} · {sourceLabel(a.source)}</span>
                                {a.overlaps.slice(0, 1).map(o => (
                                    <span key={o.workoutId} className="inbox-overlap">
                                        Looks like {o.name} ({time(o.loggedAt)}).{" "}
                                        <button type="button" className="inbox-text-btn" disabled={busy} onClick={() => run([a.id], x => mergeInboxActivity(x.id, o.workoutId))}>Same workout</button>
                                    </span>
                                ))}
                            </ListCardItem>
                        ))}
                    </ListCard>
                )}
            </div>
            {filtering && <InboxFilterSheet anchor={filterButton} items={all} filters={filters} onChange={setFilters} onClose={() => setFiltering(false)} onError={setError} />}
        </div>
    );
}

export default ActivityInboxPage;
