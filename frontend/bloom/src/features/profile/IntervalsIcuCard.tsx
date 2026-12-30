import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { disconnectIntervalsIcu, getIntervalsIcuAuthUrl, getIntervalsIcuStatus, setIntervalsIcuInboxRules, syncIntervalsIcu, type GetIntervalsIcuStatusResponse } from "../intervals-icu/api.ts";
import IntervalsIcuLogo from "./IntervalsIcuLogo.tsx";
import IntervalsIcuKeySheet from "./IntervalsIcuKeySheet.tsx";
import SourceInboxRules from "./SourceInboxRules.tsx";
import { locale, t, tn } from "../../i18n/index.ts";

const RESULT_MESSAGES: Record<string, string> = {
    "missing-scope": t("intervals.icu wasn't connected: allow access to your activities when approving."),
    denied: t("intervals.icu wasn't connected: the request was cancelled."),
};

const when = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

/**
 * Activities from intervals.icu, where head units and watches (Magene, Coros, ...) upload to. Only shown when this
 * instance offers a way to connect (its own app there, or a personal API key) and Cardio & routes is on.
 */
function IntervalsIcuCard({ onSynced }: {
    /** New workouts may be waiting. */
    onSynced: () => void;
}) {
    const cardioOn = useFeature("cardio");
    const [status, setStatus] = useState<GetIntervalsIcuStatusResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    // It refused Bloom's access at the last sync: offer to connect again.
    const [refused, setRefused] = useState(false);
    const [keyOpen, setKeyOpen] = useState(false);
    const keyButton = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        getIntervalsIcuStatus().then(setStatus).catch(() => setStatus(null));
        // The OAuth redirect comes back to /profile/apps?intervals-icu=…
        const params = new URLSearchParams(window.location.search);
        const result = params.get("intervals-icu");
        if (result) {
            if (result !== "connected") setError(RESULT_MESSAGES[result] ?? t("intervals.icu wasn't connected."));
            params.delete("intervals-icu");
            const rest = params.toString();
            window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
        }
    }, []);

    if (!cardioOn || !status || !(status.connected || status.signInAvailable || status.apiKeyAvailable)) return null;
    const { signInAvailable, apiKeyAvailable } = status;

    async function connect() {
        setError(null);
        try {
            window.location.href = await getIntervalsIcuAuthUrl();
        } catch {
            setError(t("Couldn't start connecting to intervals.icu."));
        }
    }

    async function connectedWithKey() {
        setKeyOpen(false);
        setRefused(false);
        setError(null);
        setStatus(await getIntervalsIcuStatus().catch(() => status));
    }

    async function sync() {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const { imported } = await syncIntervalsIcu();
            setNotice(imported === 0 ? t("Already up to date.") : tn(imported, "{count} new workout.", "{count} new workouts."));
            onSynced();
        } catch (e) {
            setRefused((e as { status?: number })?.status === 409);
            setError((e as { error?: string })?.error ?? t("Sync failed. Try again, or connect intervals.icu again."));
        } finally {
            setBusy(false);
        }
    }

    async function disconnect() {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            await disconnectIntervalsIcu();
            setStatus({ ...status!, connected: false, athleteName: null, connectedAt: null });
            setRefused(false);
        } catch {
            setError(t("Couldn't disconnect intervals.icu."));
        } finally {
            setBusy(false);
        }
    }

    // Signing in there is the main way; the key is the only one on an instance without its own app.
    const connectButtons = (label: string) => <>
        {apiKeyAvailable && <Button ref={keyButton} size="sm" variant={signInAvailable ? "ghost" : refused ? "primary" : "secondary"}
            aria-haspopup="dialog" aria-expanded={keyOpen} onClick={() => setKeyOpen(o => !o)}>{signInAvailable ? t("Use API key") : label}</Button>}
        {signInAvailable && <Button size="sm" variant={refused ? "primary" : "secondary"} onClick={connect}>{label}</Button>}
    </>;

    return (
        <>
            <SettingRow icon={<span className="app-logo intervals-icu" aria-hidden><IntervalsIcuLogo /></span>}
                label="intervals.icu"
                hint={status.connected
                    ? `${status.connectedAt ? t("Connected {date}", { date: when(status.connectedAt) }) : t("Connected")} · ${t("syncs every 15 min")}`
                    : t("Runs, rides and routes")}
                control={status.connected ? <>
                    {refused
                        ? connectButtons(t("Reconnect"))
                        : <Button size="sm" icon={<RefreshCw aria-hidden />} busy={busy} onClick={sync}>{t("Sync now")}</Button>}
                    <Button size="sm" variant="danger-ghost" disabled={busy} onClick={disconnect}>{t("Disconnect")}</Button>
                </> : connectButtons(t("Connect"))} />
            {keyOpen && <IntervalsIcuKeySheet anchor={keyButton} onConnected={connectedWithKey} onClose={() => setKeyOpen(false)} />}
            {error && <div className="error-banner">{error}</div>}
            {status.connected && (
                <SourceInboxRules id="intervals-icu" mode={status.inboxMode} minMinutes={status.inboxMinMinutes}
                    categories={status.inboxCategories} onSave={setIntervalsIcuInboxRules} />
            )}
            {notice && <p className="profile-ok" role="status">{notice}</p>}
        </>
    );
}

export default IntervalsIcuCard;
