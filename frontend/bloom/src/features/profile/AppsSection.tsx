import { useEffect, useState } from "react";
import { ChevronRight, Download, Inbox } from "../../components/icons/index.tsx";
import { getActivityInbox } from "../activity-inbox/api.ts";
import { setStravaInboxRules, stravaReconnectReason, type StravaStatus } from "../strava/api.ts";
import SourceInboxRules from "./SourceInboxRules.tsx";
import StravaLogo from "./StravaLogo.tsx";
import GoogleHealthCard from "./GoogleHealthCard.tsx";
import IntervalsIcuCard from "./IntervalsIcuCard.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

interface AppsSectionProps {
    strava: StravaStatus | null;
    stravaError: string | null;
    stravaImporting: boolean;
    stravaImportResult: number | null;
    handleStravaConnect: () => void;
    handleStravaDisconnect: () => void;
    handleStravaImport: () => void;
}

const date = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

/** Apps Bloom pulls data from: one row each, logo, status and its buttons. */
function AppsSection({
    strava, stravaError, stravaImporting, stravaImportResult,
    handleStravaConnect, handleStravaDisconnect, handleStravaImport,
}: AppsSectionProps) {
    // How many imported workouts still wait for a decision (null: unknown, the row still links there).
    const [waiting, setWaiting] = useState<number | null>(null);
    const countWaiting = () => { getActivityInbox().then(items => setWaiting(items.length)).catch(() => null); };
    useEffect(countWaiting, []);
    // Strava refused Bloom's access at the last sync: say so, and offer to connect again.
    const reconnect = strava?.connected ? stravaReconnectReason() : null;
    return (
        <Card as="section" className="profile-section" id="apps">
            <CardHeader title={t("Connected apps")} />
            {stravaError && <div className="error-banner">{stravaError}</div>}
            <div className="settings-rows">
                <SettingRow icon={<span className="app-logo strava" aria-hidden><StravaLogo /></span>}
                    label={strava?.connected ? strava.athleteName ?? "Strava" : "Strava"}
                    hint={reconnect ? t("Needs reconnecting: {reconnect}", { reconnect })
                        : strava?.connected ? strava.connectedAt ? t("Connected {date}", { date: date(strava.connectedAt) }) : t("Connected") : t("Runs, rides and routes")}
                    control={reconnect ? <>
                        <Button size="sm" variant="primary" onClick={handleStravaConnect}>{t("Reconnect")}</Button>
                        <Button size="sm" variant="danger-ghost" onClick={handleStravaDisconnect}>{t("Disconnect")}</Button>
                    </> : strava?.connected ? <>
                        <Button size="sm" icon={<Download aria-hidden />} busy={stravaImporting} onClick={handleStravaImport}>{stravaImporting ? t("Importing…") : t("Import history")}</Button>
                        <Button size="sm" variant="danger-ghost" onClick={handleStravaDisconnect}>{t("Disconnect")}</Button>
                    </> : <Button size="sm" onClick={handleStravaConnect}>{t("Connect")}</Button>} />
                {strava?.connected && (
                    <SourceInboxRules id="strava" mode={strava.inboxMode} minMinutes={strava.inboxMinMinutes} categories={strava.inboxCategories}
                        onSave={setStravaInboxRules} />
                )}
                <GoogleHealthCard />
                <IntervalsIcuCard onSynced={countWaiting} />
                <SettingRow icon={<span className="app-logo inbox" aria-hidden><Inbox size={18} /></span>}
                    label={t("Workouts waiting")}
                    hint={waiting ? undefined : t("Nothing waiting")}
                    control={<Button size="sm" variant={waiting ? "secondary" : "ghost"} to="/logbook/inbox" iconEnd={<ChevronRight aria-hidden />}>{waiting ? t("Review {waiting}", { waiting }) : t("Open")}</Button>} />
            </div>
            {stravaImportResult !== null && (
                <p className="profile-ok" role="status">
                    {stravaImportResult === 0 ? t("No new Strava activities.") : (stravaImportResult === 1 ? t("Imported {count} activity from Strava.", { count: stravaImportResult }) : t("Imported {count} activities from Strava.", { count: stravaImportResult }))}
                </p>
            )}
        </Card>
    );
}

export default AppsSection;
