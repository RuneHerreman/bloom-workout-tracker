import { useEffect, useRef, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { disconnectIntervalsIcu, getIntervalsIcuAuthUrl, getIntervalsIcuStatus, setIntervalsIcuInboxRules, syncIntervalsIcu, type GetIntervalsIcuStatusResponse } from "../intervals-icu/api.ts";
import AppRow from "./AppRow.tsx";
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
 * Activities from intervals.icu, where head units and watches (Magene, Coros, ...) upload to. Always shown with
 * Cardio & routes on; signing in there says so when this instance has no app at intervals.icu yet.
 */
function IntervalsIcuCard({ initial, onSynced, oneWay }: {
    /** Its status, where the page already knows it. */
    initial?: GetIntervalsIcuStatusResponse | null;
    /** New workouts may be waiting. */
    onSynced?: () => void;
    /** One Connect button: signing in, or a key where this Bloom can't sign in there. */
    oneWay?: boolean;
}) {
    const cardioOn = useFeature("cardio");
    const programsOn = useFeature("programs");
    const [status, setStatus] = useState<GetIntervalsIcuStatusResponse | null>(initial ?? null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    // It refused Bloom's access at the last sync: offer to connect again.
    const [refused, setRefused] = useState(false);
    const [keyOpen, setKeyOpen] = useState(false);
    const keyButton = useRef<HTMLButtonElement>(null);
    const connectButton = useRef<HTMLButtonElement>(null);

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

    if (!cardioOn || !status) return null;
    const { signInAvailable, apiKeyAvailable } = status;
    const cantSend = programsOn && status.publishProblem === "AccessRefused";

    function toggleKey() {
        setError(null);
        setKeyOpen(o => !o);
    }

    async function connect() {
        // Connected with a key before, and there is no signing in here: a new key is the way back.
        if ((refused || cantSend || oneWay) && !signInAvailable && apiKeyAvailable) { toggleKey(); return; }
        if (!signInAvailable) {
            setError(t("Signing in at intervals.icu isn't set up on this Bloom yet."));
            return;
        }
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
            const { imported, publishProblem } = await syncIntervalsIcu();
            setStatus(s => s && { ...s, publishProblem });
            // Nothing new came in, but the rides didn't go out: that row says so.
            setNotice(imported === 0 ? publishProblem && programsOn ? null : t("Already up to date.") : tn(imported, "{count} new workout.", "{count} new workouts."));
            onSynced?.();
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
            setOpen(false);
        } catch {
            setError(t("Couldn't disconnect intervals.icu."));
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
            <AppRow name="intervals.icu" logo={<span className="app-logo intervals-icu" aria-hidden><IntervalsIcuLogo /></span>} connected={status.connected}
                brings={t("Runs, rides and routes")} mode={status.inboxMode} lost={refused || (cantSend && t("Can't send planned rides"))} onConnect={connect} connectRef={connectButton}
                otherWay={apiKeyAvailable && !oneWay && <Button ref={keyButton} size="sm" variant="ghost" aria-haspopup="dialog" aria-expanded={keyOpen} onClick={toggleKey}>{t("API key")}</Button>}
                open={open} onOpen={setOpen}>
                <SourceInboxRules id="intervals-icu" mode={status.inboxMode} minMinutes={status.inboxMinMinutes} categories={status.inboxCategories} everydayRules={status.everydayRules}
                    onSave={async next => {
                        await setIntervalsIcuInboxRules(next);
                        setStatus(s => s && { ...s, inboxMode: next.mode, inboxMinMinutes: next.minMinutes, inboxCategories: next.categories, everydayRules: next.everydayRules ?? s.everydayRules });
                    }} />
                {programsOn && <SettingRow label={t("Planned rides")}
                    hint={cantSend ? t("Not sent: connect again") : status.publishProblem ? t("Not sent, trying again within the hour") : t("On your calendar there, 2 weeks ahead")}
                    info={t("For a Magene: in OnelapFit open Indoor training, Workouts, Import training plan, Intervals.icu, then send the ride to your device.")} />}
                {!refused && <SettingRow label={t("Sync")} hint={t("Every 15 min")}
                    control={<Button size="sm" variant="soft" busy={busy} onClick={sync}>{t("Sync now")}</Button>} />}
                <SettingRow label={status.athleteName || t("Connected")} hint={status.connectedAt ? t("Connected {date}", { date: when(status.connectedAt) }) : undefined}
                    control={<Button size="sm" variant="danger-ghost" disabled={busy} onClick={disconnect}>{t("Disconnect")}</Button>} />
                {messages}
            </AppRow>
            {keyOpen && <IntervalsIcuKeySheet anchor={status.connected || oneWay ? connectButton : keyButton} onConnected={connectedWithKey} onClose={() => setKeyOpen(false)} />}
            {!open && messages}
        </>
    );
}

export default IntervalsIcuCard;
