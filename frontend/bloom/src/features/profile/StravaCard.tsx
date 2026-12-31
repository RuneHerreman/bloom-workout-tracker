import { useEffect, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { disconnectStrava, getStravaAuthUrl, getStravaStatus, importStravaHistory, setStravaInboxRules, stravaReconnectReason, type StravaStatus } from "../strava/api.ts";
import AppRow from "./AppRow.tsx";
import SourceInboxRules from "./SourceInboxRules.tsx";
import StravaLogo from "./StravaLogo.tsx";
import { locale, t } from "../../i18n/index.ts";

const NOT_CONNECTED: StravaStatus = { connected: false, athleteName: null, connectedAt: null, inboxMode: "Inbox", inboxMinMinutes: 20, inboxCategories: [] };
const date = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

/** Activities and routes from Strava. */
function StravaCard({ initial }: { /** Its status, where the page already knows it. */ initial?: StravaStatus | null }) {
    const [status, setStatus] = useState<StravaStatus | null>(initial ?? null);
    const [error, setError] = useState<string | null>(null);
    const [imported, setImported] = useState<number | null>(null);
    const [importing, setImporting] = useState(false);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        getStravaStatus().then(setStatus).catch(() => setStatus(NOT_CONNECTED));
        // Strava's OAuth redirect comes back to /profile/apps?strava=…
        const params = new URLSearchParams(window.location.search);
        const result = params.get("strava");
        if (result) {
            if (result === "missing-scope") setError(t("Strava wasn't connected — tick \"View data about your activities\" when approving"));
            if (result === "denied") setError(t("Strava wasn't connected: the request was cancelled."));
            params.delete("strava");
            const rest = params.toString();
            window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
        }
    }, []);

    if (!status) return null;
    // Strava refused Bloom's access at the last sync: say so, and offer to connect again.
    const lost = status.connected && stravaReconnectReason() !== null;

    async function connect() {
        setError(null);
        try {
            window.location.href = await getStravaAuthUrl();
        } catch {
            setError(t("Failed to connect to Strava"));
        }
    }

    async function disconnect() {
        setOpen(false);
        setError(null);
        try {
            await disconnectStrava();
            setStatus(NOT_CONNECTED);
            setImported(null);
        } catch {
            setError(t("Failed to disconnect Strava"));
        }
    }

    async function importHistory() {
        setImporting(true);
        setError(null);
        setImported(null);
        try {
            setImported((await importStravaHistory()).imported);
        } catch {
            setError(t("Import failed — check your connection and try again"));
        } finally {
            setImporting(false);
        }
    }

    const messages = <>
        {error && <div className="error-banner">{error}</div>}
        {imported !== null && (
            <p className="profile-ok" role="status">
                {imported === 0 ? t("No new Strava activities.") : imported === 1 ? t("Imported {count} activity from Strava.", { count: imported }) : t("Imported {count} activities from Strava.", { count: imported })}
            </p>
        )}
    </>;
    return (
        <>
            <AppRow name="Strava" logo={<span className="app-logo strava" aria-hidden><StravaLogo /></span>} connected={status.connected}
                brings={t("Runs, rides and routes")} mode={status.inboxMode} lost={lost} onConnect={connect} open={open} onOpen={setOpen}>
                <SourceInboxRules id="strava" mode={status.inboxMode} minMinutes={status.inboxMinMinutes} categories={status.inboxCategories} everydayRules={status.everydayRules}
                    onSave={async next => {
                        await setStravaInboxRules(next);
                        setStatus(s => s && { ...s, inboxMode: next.mode, inboxMinMinutes: next.minMinutes, inboxCategories: next.categories, everydayRules: next.everydayRules ?? s.everydayRules });
                    }} />
                {!lost && <SettingRow label={t("Import history")}
                    control={<Button size="sm" variant="soft" busy={importing} onClick={importHistory}>{importing ? t("Importing…") : t("Import")}</Button>} />}
                <SettingRow label={status.athleteName ?? t("Connected")} hint={status.connectedAt ? t("Connected {date}", { date: date(status.connectedAt) }) : undefined}
                    control={<Button size="sm" variant="danger-ghost" onClick={disconnect}>{t("Disconnect")}</Button>} />
                {messages}
            </AppRow>
            {!open && messages}
        </>
    );
}

export default StravaCard;
