import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { disconnectGoogleHealth, getGoogleHealthAuthUrl, getGoogleHealthStatus, setGoogleExerciseRules, syncGoogleHealth, type GoogleHealthStatus } from "../google-health/api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import GoogleLogo from "./GoogleLogo.tsx";
import SourceInboxRules from "./SourceInboxRules.tsx";
import { locale } from "../../i18n/index.ts";

const RESULT_MESSAGES: Record<string, string> = {
    "missing-scope": "Google Health wasn't connected: allow access to activity, sleep and health metrics when approving.",
    denied: "Google Health wasn't connected: the request was cancelled.",
};

const when = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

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
            if (result === "connected") setNotice("Google Health connected. Your history is importing; it shows up in Insights in a few minutes.");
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
            setNotice(!status?.lastSyncedAt ? "Importing your history in the background. Check back in a few minutes." : total === 0 ? "Already up to date." : `Updated ${r.steps} days of steps, ${r.sleep} nights of sleep, ${r.heart} days of heart data and ${r.body ?? 0} weigh-ins. ${r.exercise ?? 0} new workouts.`);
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
            <SettingRow icon={<span className="app-logo google" aria-hidden><GoogleLogo /></span>}
                label="Google Health"
                hint={status.connected
                    ? `Connected${status.connectedAt ? ` ${when(status.connectedAt)}` : ""} · ${status.webhooks ? "live" : "syncs every 15 min"}`
                    : "Steps, sleep, heart rate and weight"}
                control={status.connected ? <>
                    <Button size="sm" icon={<RefreshCw aria-hidden />} busy={busy && !confirming} onClick={sync}>Sync now</Button>
                    <Button size="sm" variant="danger-ghost" disabled={busy} onClick={() => setConfirming(true)}>Disconnect</Button>
                </> : <Button size="sm" onClick={connect}>Connect</Button>} />
            {error && <div className="error-banner">{error}</div>}

            {status.connected && (
                <SourceInboxRules id="google" mode={status.exerciseMode ?? "Inbox"} minMinutes={status.exerciseMinMinutes ?? 20}
                    categories={status.exerciseCategories ?? []} onSave={setGoogleExerciseRules} />
            )}

            {confirming && (
                <div className="profile-confirm" role="group" aria-label="Disconnect Google Health">
                    <p>Bloom stops syncing. What it imported stays unless you tick the box.</p>
                    <Checkbox label="Also delete what Google Health imported" checked={deleteData} onChange={e => setDeleteData(e.target.checked)} />
                    <div className="profile-form-actions">
                        <Button variant="ghost" disabled={busy} onClick={() => { setConfirming(false); setDeleteData(false); }}>Cancel</Button>
                        <Button variant="danger" busy={busy} onClick={disconnect}>Disconnect</Button>
                    </div>
                </div>
            )}

            {notice && <p className="profile-ok" role="status">{notice}</p>}
        </>
    );
}

export default GoogleHealthCard;
