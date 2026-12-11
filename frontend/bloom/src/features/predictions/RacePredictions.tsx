import { usePreferences } from "../../context/PreferencesContext.tsx";
import { formatTime } from "../goals/goalText.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { getRacePredictions } from "./api.ts";
import { raceDetail, raceNote } from "./predictionText.ts";

/** Race times from your best efforts; nothing at all when Predictions are off or there's nothing to go by. */
function RacePredictions() {
    const on = usePreferences().preferences.feedback.predictions;
    const { data } = useLoad(on ? "race-predictions" : null, getRacePredictions);
    if (!on || !data) return null;
    return (
        <section className="metric-panel race-predictions" aria-labelledby="race-predictions">
            <h2 id="race-predictions" className="metric-section-title">Race predictions</h2>
            <ul className="metric-rows">
                {data.races.map(r => (
                    <li key={r.key}>
                        <span className="metric-row-label">{r.label}<span className="metric-row-sub">{raceDetail(r)}</span></span>
                        <span className="metric-row-value">{r.seconds == null ? "–" : formatTime(r.seconds)}</span>
                    </li>
                ))}
            </ul>
            <p className="metric-note">{raceNote(data)}</p>
        </section>
    );
}

export default RacePredictions;
