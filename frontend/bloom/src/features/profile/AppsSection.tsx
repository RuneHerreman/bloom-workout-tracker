import { Download } from "lucide-react";
import Button from "../../components/general/ButtonComponent.tsx";
import type { StravaStatus } from "../strava/api.ts";
import StravaLogo from "./StravaLogo.tsx";
import GoogleHealthCard from "./GoogleHealthCard.tsx";

interface AppsSectionProps {
    strava: StravaStatus | null;
    stravaError: string | null;
    stravaImporting: boolean;
    stravaImportResult: number | null;
    handleStravaConnect: () => void;
    handleStravaDisconnect: () => void;
    handleStravaImport: () => void;
}

function AppsSection({
    strava, stravaError, stravaImporting, stravaImportResult,
    handleStravaConnect, handleStravaDisconnect, handleStravaImport,
}: AppsSectionProps) {
    return (
        <section className="profile-section" id="apps">
            <div className="profile-section-head">
                <h2 className="profile-section-title">Connected apps</h2>
                <p className="profile-section-desc">Bring runs and rides in from Strava, and steps, sleep and heart data from Google Health.</p>
            </div>

            {stravaError && <div className="error-banner">{stravaError}</div>}

            <div className="strava-connection">
                <div className="strava-connection-info">
                    <div className="strava-logo strava-logo-mark" aria-hidden><StravaLogo /></div>
                    <div className="strava-connection-text">
                        {strava?.connected ? (
                            <>
                                <span className="strava-connection-name">{strava.athleteName ?? "Strava"}</span>
                                <span className="strava-connection-date">
                                    Connected {strava.connectedAt ? new Date(strava.connectedAt).toLocaleDateString() : ""}
                                </span>
                            </>
                        ) : (
                            <>
                                <span className="strava-connection-name">Strava</span>
                                <span className="strava-connection-date">Not connected</span>
                            </>
                        )}
                    </div>
                </div>

                <div className="strava-connection-actions">
                    {strava?.connected ? (
                        <>
                            <Button text={stravaImporting ? "Importing…" : "Import history"} style="white" icon={<Download size={14} />} disabled={stravaImporting} onClick={handleStravaImport} />
                            <button type="button" className="button-component red" onClick={handleStravaDisconnect}>Disconnect</button>
                        </>
                    ) : (
                        <Button text="Connect Strava" style="white" onClick={handleStravaConnect} />
                    )}
                </div>
            </div>

            {stravaImportResult !== null && (
                <p className="strava-import-success">
                    {stravaImportResult === 0
                        ? "No new activities to import."
                        : `Imported ${stravaImportResult} activit${stravaImportResult === 1 ? "y" : "ies"} from Strava.`}
                </p>
            )}

            <GoogleHealthCard />
        </section>
    );
}

export default AppsSection;
