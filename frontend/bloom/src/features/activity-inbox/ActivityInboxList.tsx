import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import Button from "../../components/general/ButtonComponent.tsx";
import { acceptInboxActivity, dismissInboxActivity, getActivityInbox, mergeInboxActivity, type InboxActivityData } from "./api.ts";
import "./activity-inbox.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function facts(a: InboxActivityData): string {
    const parts = [`${day(a.startedAt)}, ${time(a.startedAt)}`, `${a.durationMinutes} min`];
    if (a.distanceKm > 0) parts.push(`${a.distanceKm.toLocaleString("en-GB", { maximumFractionDigits: 1 })} km`);
    if (a.avgHeartRate) parts.push(`avg ${a.avgHeartRate} bpm`);
    if (a.kcal) parts.push(`${a.kcal} kcal`);
    return parts.join(" · ");
}

/**
 * Workouts a connected app reported that wait for a decision: log one, say it is a workout you already logged
 * (it overlaps one), or leave it out. `onChange` reports how many are still waiting.
 */
function ActivityInboxList({ onChange }: { onChange?: (pending: number) => void }) {
    const [items, setItems] = useState<InboxActivityData[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getActivityInbox().then(setItems).catch(() => setError("Couldn't load the workouts waiting for you."));
    }, []);

    function done(id: string) {
        const rest = (items ?? []).filter(a => a.id !== id);
        setItems(rest);
        onChange?.(rest.length);
    }

    async function act(a: InboxActivityData, run: () => Promise<void>) {
        setBusy(a.id);
        setError(null);
        try {
            await run();
            done(a.id);
        } catch (e) {
            setError((e as { error?: string })?.error ?? "That didn't work. Try again.");
        } finally {
            setBusy(null);
        }
    }

    if (items === null) return error ? <div className="error-banner">{error}</div> : null;
    if (items.length === 0) return error ? <div className="error-banner">{error}</div> : <p className="activity-inbox-empty">No workouts waiting for a decision.</p>;

    return (
        <>
            {error && <div className="error-banner">{error}</div>}
            <ul className="activity-inbox" aria-label="Workouts waiting for a decision">
                {items.map(a => (
                    <li key={a.id} className="activity-inbox-item">
                        <div className="activity-inbox-main">
                            <span className="activity-inbox-name">{a.name}</span>
                            <span className="activity-inbox-facts">{facts(a)}</span>
                            {a.overlaps.length > 0 && (
                                <span className="activity-inbox-overlap">
                                    You logged {a.overlaps.map(o => `${o.name} (${time(o.loggedAt)})`).join(", ")} around then. Is it the same workout?
                                </span>
                            )}
                        </div>
                        <div className="activity-inbox-actions">
                            {a.overlaps.slice(0, 1).map(o => (
                                <Button key={o.workoutId} text="Same workout" style="white" disabled={busy === a.id}
                                    onClick={() => act(a, () => mergeInboxActivity(a.id, o.workoutId))} />
                            ))}
                            <Button text="Log it" style="white" icon={<Check size={14} />} disabled={busy === a.id}
                                onClick={() => act(a, () => acceptInboxActivity(a.id))} />
                            <Button text={`Dismiss ${a.name}`} style="grey" icon={<X size={14} />} iconOnly disabled={busy === a.id}
                                onClick={() => act(a, () => dismissInboxActivity(a.id))} />
                        </div>
                    </li>
                ))}
            </ul>
        </>
    );
}

export default ActivityInboxList;
