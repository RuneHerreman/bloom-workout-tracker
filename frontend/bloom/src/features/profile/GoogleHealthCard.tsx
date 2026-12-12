import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import Button from "../../components/general/ButtonComponent.tsx";
import { disconnectGoogleHealth, getGoogleHealthAuthUrl, getGoogleHealthStatus, syncGoogleHealth, type GoogleHealthStatus } from "../google-health/api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import GoogleLogo from "./GoogleLogo.tsx";
import GoogleWorkoutRules from "./GoogleWorkoutRules.tsx";
import ActivityInboxList from "../activity-inbox/ActivityInboxList.tsx";

const RESULT_MESSAGES: Record<string, string> = {
    "missing-scope": "Google Health wasn't connected: allow access to activity, sleep and health metrics when approving.",
    denied: "Google Health wasn't connected: the request was cancelled.",
};

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/**
 * Steps, sleep, resting heart rate and HRV from Google Health. Only shown when this instance has a Google client
 * configured and the Health data module is on.
 */
function GoogleHealthCard() {
    const healthOn = useFeature("healthData");
    const [status, setStatus] = useState<GoogleHealthStatus | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [deleteData, setDeleteData] = useState(false);

    useEffect(() => {
        getGoogleHealthStatus().then(setStatus).catch(() => setStatus(null));
        // Google's OAuth redirect comes back to /profile/apps?google-health=…
        const params = new URLSearchParams(window.location.search);
        const result = params.get("google-health");
        if (result) {
            if (result === "connected") setNotice("Google Health connected. The last 90 days are in Insights, then Health.");
            else if (result === "import-failed") setError("Google Health is connected, but the first import failed. Press Sync now to try again.");
            else setError(RESULT_MESSAGES[result] ?? "Google Health wasn't connected.");
            params.delete("google-health");
            const rest = params.toString();
            window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
        }
    }, []);

    if (!healthOn || !status?.available) return null;

    async function connect() {
        setError(null);
        try {
            window.location.href = await getGoogleHealthAuthUrl();
        } catch {
            setError("Couldn't start connecting to Google Health.");
        }
    }

    async function sync() {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const r = await syncGoogleHealth();
            const total = r.steps + r.sleep + r.heart + (r.body ?? 0) + (r.exercise ?? 0);
            setNotice(total === 0 ? "Already up to date." : `Updated ${r.steps} days of steps, ${r.sleep} nights of sleep, ${r.heart} days of heart data and ${r.body ?? 0} weigh-ins. ${r.exercise ?? 0} new workouts.`);
            setStatus(await getGoogleHealthStatus());
        } catch (e) {
            setError((e as { error?: string })?.error ?? "Sync failed. Try again, or connect Google Health again.");
        } finally {
            setBusy(false);
        }
    }

    async function disconnect() {
        setBusy(true);
        setError(null);
        try {
            await disconnectGoogleHealth(deleteData);
            setStatus({ ...status!, connected: false, connectedAt: null, lastSyncedAt: null, webhooks: false });
            setNotice(deleteData ? "Google Health disconnected and its data deleted." : "Google Health disconnected. Your imported data stays.");
            setConfirming(false);
            setDeleteData(false);
        } catch {
            setError("Couldn't disconnect Google Health.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            {error && <div className="error-banner">{error}</div>}
            <div className="strava-connection">
                <div className="strava-connection-info">
                    <div className="strava-logo google-health-logo" aria-hidden><GoogleLogo /></div>
                    <div className="strava-connection-text">
                        <span className="strava-connection-name">Google Health</span>
                        <span className="strava-connection-date">
                            {status.connected
                                ? `Connected${status.connectedAt ? ` ${when(status.connectedAt)}` : ""} · ${status.webhooks ? "new data within a minute" : "syncs daily"}`
                                : "Steps, sleep, heart rate, weight and more"}
                        </span>
                    </div>
                </div>
                <div className="strava-connection-actions">
                    {status.connected ? (
                        <>
                            <Button text={busy && !confirming ? "Syncing…" : "Sync now"} style="white" icon={<RefreshCw size={14} />} disabled={busy} onClick={sync} />
                            <button type="button" className="button-component red" disabled={busy} onClick={() => setConfirming(true)}>Disconnect</button>
                        </>
                    ) : (
                        <Button text="Connect Google Health" style="white" onClick={connect} />
                    )}
                </div>
            </div>

            {status.connected && (
                <GoogleWorkoutRules mode={status.exerciseMode ?? "Inbox"} minMinutes={status.exerciseMinMinutes ?? 20} categories={status.exerciseCategories ?? []} />
            )}

            {status.connected && (status.pendingActivities ?? 0) > 0 && (
                <div className="google-workout-inbox">
                    <h3 className="google-workout-inbox-title">Workouts waiting for you ({status.pendingActivities})</h3>
                    <ActivityInboxList onChange={pending => setStatus(s => s && { ...s, pendingActivities: pending })} />
                </div>
            )}

            {confirming && (
                <div className="google-health-confirm" role="group" aria-label="Disconnect Google Health">
                    <p>Bloom forgets its access and stops syncing. What it imported stays unless you tick the box.</p>
                    <label className="google-health-confirm-check">
                        <input type="checkbox" checked={deleteData} onChange={e => setDeleteData(e.target.checked)} />
                        Also delete the steps, sleep and heart data from Google Health
                    </label>
                    <div className="google-health-confirm-actions">
                        <button type="button" className="button-component grey" disabled={busy} onClick={() => { setConfirming(false); setDeleteData(false); }}>Cancel</button>
                        <button type="button" className="button-component red" disabled={busy} onClick={disconnect}>{busy ? "Disconnecting…" : "Disconnect"}</button>
                    </div>
                </div>
            )}

            {notice && <p className="strava-import-success">{notice}</p>}
        </>
    );
}

export default GoogleHealthCard;
