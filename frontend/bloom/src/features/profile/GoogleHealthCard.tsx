import { useEffect, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { disconnectGoogleHealth, getGoogleHealthAuthUrl, getGoogleHealthStatus, setGoogleExerciseRules, syncGoogleHealth, type GoogleHealthStatus } from "../google-health/api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import AppRow from "./AppRow.tsx";
import GoogleLogo from "./GoogleLogo.tsx";
import SourceInboxRules from "./SourceInboxRules.tsx";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

const RESULT_MESSAGES: Record<string, string> = {
    "missing-scope": t("Google Health wasn't connected: allow access to activity, sleep and health metrics when approving."),
    denied: t("Google Health wasn't connected: the request was cancelled."),
};

const when = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

/**
 * Steps, sleep, resting heart rate and HRV from Google Health. Only shown when this instance has a Google client
 * configured and the Health data module is on.
 */
function GoogleHealthCard({ initial }: { /** Its status, where the page already knows it. */ initial?: GoogleHealthStatus | null }) {
    const healthOn = useFeature("healthData");
    const [status, setStatus] = useState<GoogleHealthStatus | null>(initial ?? null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [deleteData, setDeleteData] = useState(false);

    useEffect(() => {
        getGoogleHealthStatus().then(setStatus).catch(() => setStatus(null));
        // Google's OAuth redirect comes back to /profile/apps?google-health=…
        const params = new URLSearchParams(window.location.search);
        const result = params.get("google-health");
        if (result) {
            if (result === "connected") setNotice(t("Google Health connected. Your history is importing; it shows up in Insights in a few minutes."));
            else setError(RESULT_MESSAGES[result] ?? t("Google Health wasn't connected."));
            params.delete("google-health");
            const rest = params.toString();
            window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
        }
    }, []);

    if (!healthOn || !status?.available) return null;

    function show(next: boolean) {
        setOpen(next);
        setConfirming(false);
        setDeleteData(false);
    }

    async function connect() {
        setError(null);
        try {
            window.location.href = await getGoogleHealthAuthUrl();
        } catch {
            setError(t("Couldn't start connecting to Google Health."));
        }
    }

    async function sync() {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const r = await syncGoogleHealth();
            const total = r.steps + r.sleep + r.heart + (r.body ?? 0) + (r.exercise ?? 0);
            setNotice(!status?.lastSyncedAt ? t("Importing your history in the background. Check back in a few minutes.") : total === 0 ? t("Already up to date.") : t("Updated {steps} days of steps, {sleep} nights of sleep, {heart} days of heart data and {value} weigh-ins. {value2} new workouts.", { steps: r.steps, sleep: r.sleep, heart: r.heart, value: r.body ?? 0, value2: r.exercise ?? 0 }));
            setStatus(await getGoogleHealthStatus());
        } catch (e) {
            setError((e as { error?: string })?.error ?? t("Sync failed. Try again, or connect Google Health again."));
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
            setNotice(deleteData ? t("Google Health disconnected and its data deleted.") : t("Google Health disconnected. Your imported data stays."));
            show(false);
        } catch {
            setError(t("Couldn't disconnect Google Health."));
        } finally {
            setBusy(false);
        }
    }

    const messages = <>
        {error && <div className="error-banner">{error}</div>}
        {notice && <p className="profile-ok" role="status">{notice}</p>}
    </>;
    return (
        <>
            <AppRow name={t("Google Health")} logo={<span className="app-logo google" aria-hidden><GoogleLogo /></span>} connected={status.connected}
                brings={t("Steps, sleep, heart rate and weight")} mode={status.exerciseMode ?? "Inbox"} onConnect={connect} open={open} onOpen={show}>
                {confirming ? (
                    <div className="app-disconnect" role="group" aria-label={t("Disconnect Google Health")}>
                        <p>{t("Bloom stops syncing. What it imported stays unless you tick the box.")}</p>
                        <Checkbox label={t("Also delete what Google Health imported")} checked={deleteData} onChange={e => setDeleteData(e.target.checked)} />
                        {error && <div className="error-banner">{error}</div>}
                        <SheetActions>
                            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>{t("Back")}</Button>
                            <Button variant="danger" busy={busy} onClick={disconnect}>{t("Disconnect")}</Button>
                        </SheetActions>
                    </div>
                ) : <>
                    <SourceInboxRules id="google" mode={status.exerciseMode ?? "Inbox"} minMinutes={status.exerciseMinMinutes ?? 20}
                        categories={status.exerciseCategories ?? []} everydayRules={status.everydayRules}
                        onSave={async next => {
                            await setGoogleExerciseRules(next);
                            setStatus(s => s && { ...s, exerciseMode: next.mode, exerciseMinMinutes: next.minMinutes, exerciseCategories: next.categories, everydayRules: next.everydayRules ?? s.everydayRules });
                        }} />
                    <SettingRow label={t("Sync")} hint={status.webhooks ? t("As soon as something is new") : t("Every 15 min")}
                        control={<Button size="sm" variant="soft" busy={busy} onClick={sync}>{t("Sync now")}</Button>} />
                    <SettingRow label={t("Connected")} hint={status.connectedAt ? when(status.connectedAt) : undefined}
                        control={<Button size="sm" variant="danger-ghost" disabled={busy} onClick={() => setConfirming(true)}>{t("Disconnect")}</Button>} />
                    {messages}
                </>}
            </AppRow>
            {!open && messages}
        </>
    );
}

export default GoogleHealthCard;
