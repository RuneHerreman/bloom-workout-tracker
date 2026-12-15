import { Link } from "react-router-dom";
import InfoHint from "../../../components/general/InfoHint.tsx";
import { HeartPulse } from "lucide-react";
import { formatClock, type Streams } from "../activityData.ts";
import { ZONE_NAMES, calculateBounds, formatRange, percentages, zoneColourVar, zoneRanges } from "../../zones/zones.ts";
import "../../../assets/css/zones-shared.css";

/**
 * Time in each heart-rate zone for this activity: one bar, and a table with the range, the time and the share per zone.
 * The seconds come from the server and add up to the moving time. Without zones it asks you to set them (profile).
 */
function ActivityZones({ streams }: { streams: Streams }) {
    const { zones, zoneSeconds } = streams;

    if (!zones) {
        const peak = streams.stats.maxHr;
        const preview = peak ? calculateBounds("MaxHr", { maxHr: Math.round(peak), restingHr: null, lthr: null }) : null;
        return (
            <p className="activity-zones-note" data-testid="zones-prompt">
                <HeartPulse size={18} aria-hidden />
                <span>
                    Set your heart-rate zones to see how long this activity was easy and how long hard.
                    {preview && <> A good start is % of max heart rate: with the {Math.round(peak!)} bpm you reached here, zone 5 would begin above {preview[3]} bpm.</>}
                    {" "}<Link to="/profile/body#zones">Set up heart-rate zones</Link>
                </span>
            </p>
        );
    }

    if (!zoneSeconds) {
        return (
            <p className="activity-zones-note">
                <HeartPulse size={18} aria-hidden />
                <span>Time in zone needs a clock and a moving stretch with heart rate, and this activity has neither.</span>
            </p>
        );
    }

    const pct = percentages(zoneSeconds);
    const total = zoneSeconds.reduce((a, b) => a + b, 0);
    const ranges = zoneRanges(zones.upperBounds);
    const summary = zoneSeconds.map((s, z) => `Zone ${z + 1} ${formatClock(s)}, ${pct[z]} percent`).join("; ");

    return (
        <div className="activity-zones" data-testid="zones">
            <div className="activity-zones-bar" role="img" aria-label={`Time in zone. ${summary}`}>
                {zoneSeconds.map((s, z) => s > 0 && (
                    <span key={z} className="activity-zones-seg" style={{ flexGrow: s, flexBasis: 0, background: zoneColourVar(z) }} />
                ))}
            </div>
            <div className="zones-table-scroll" tabIndex={0} role="region" aria-label="Time in each heart-rate zone">
                <table className="activity-zones-table">
                    <thead>
                        <tr>
                            <th scope="col">Zone</th>
                            <th scope="col">HR (bpm)</th>
                            <th scope="col" className="zones-bar-col"><span className="sr-only">Share of the time</span></th>
                            <th scope="col">Time</th>
                            <th scope="col">Share</th>
                        </tr>
                    </thead>
                    <tbody>
                        {zoneSeconds.map((s, z) => (
                            <tr key={z} data-testid={`zone-row-${z + 1}`}>
                                <th scope="row">
                                    <span className="zone-swatch" style={{ background: zoneColourVar(z) }} aria-hidden="true" />
                                    Zone {z + 1} <span className="zones-zone-name">{ZONE_NAMES[z]}</span>
                                </th>
                                <td>{formatRange(ranges[z])}</td>
                                <td className="zones-bar-col" aria-hidden="true">
                                    <span className="zones-bar" style={{ width: `${pct[z]}%`, background: zoneColourVar(z) }} />
                                </td>
                                <td>{formatClock(s)}</td>
                                <td>{pct[z]}%</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr>
                            <th scope="row">Moving time</th>
                            <td />
                            <td className="zones-bar-col" />
                            <td>{formatClock(total)}</td>
                            <td>100%</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            <p className="zones-hint">
                <Link to="/profile/body#zones">Change zones</Link>
                <InfoHint title="Time in zone">Stopped time isn't counted. Change your zones and every activity is recounted.</InfoHint>
            </p>
        </div>
    );
}

export default ActivityZones;
