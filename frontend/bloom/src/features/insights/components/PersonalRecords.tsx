import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PrBadge from "../../../components/general/PrBadge.tsx";
import { effortDetail, effortValue, type EffortRecord } from "../../activity/bestEfforts.ts";
import { getBestEfforts } from "../../activity/bestEffortsApi.ts";
import { inRange, type Range } from "../analysis.ts";
import "../../../assets/css/best-efforts.css";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function RecordTile({ record, range }: { record: EffortRecord; range: Range }) {
    const { best, progression } = record;
    const improved = progression.length - 1;
    // A PR badge only for a record set inside the period being looked at (and only when PR celebrations are on).
    const fresh = best.effort.isPr && inRange(best.startedAt, range);
    return (
        <li className="pr-tile">
            <Link to={`/activities/${best.workoutId}`} className="pr-tile-link" data-testid={`record-${record.key}`}>
                <span className="pr-tile-label">{record.label}{fresh && <PrBadge />}</span>
                <span className="pr-tile-value">{effortValue(best.effort)}</span>
                <span className="pr-tile-note">
                    {effortDetail(best.effort)} · {fmtDate(best.startedAt)}
                </span>
                {improved > 0 && (
                    <span className="pr-tile-note">
                        Improved {improved} time{improved !== 1 ? "s" : ""} since {fmtDate(progression[0].startedAt)}
                    </span>
                )}
            </Link>
        </li>
    );
}

/**
 * Personal records over every GPS activity: fastest 400 m ... marathon for runs, best 5/20/60 minutes for rides.
 * All time, whatever period the page shows; a PR badge marks records set inside that period. Renders nothing until
 * there is something to show (no GPS activities, still loading, or the request failed: records are an extra).
 */
function PersonalRecords({ range }: { range: Range }) {
    const [records, setRecords] = useState<EffortRecord[]>([]);

    useEffect(() => {
        let alive = true;
        getBestEfforts().then(r => { if (alive) setRecords(r); }, () => { if (alive) setRecords([]); });
        return () => { alive = false; };
    }, []);

    if (records.length === 0) return null;
    const groups = [
        { title: "Running", items: records.filter(r => r.sport === "Running") },
        { title: "Cycling", items: records.filter(r => r.sport === "Cycling") },
    ].filter(g => g.items.length > 0);

    return (
        <section className="panel" aria-labelledby="personal-records-title" data-testid="personal-records">
            <header className="panel-head">
                <h2 className="panel-title" id="personal-records-title">Personal records</h2>
                <p className="panel-desc">Fastest stretches found inside your GPS activities, all time</p>
            </header>
            {groups.map(g => (
                <div key={g.title} className="pr-group">
                    <h3 className="pr-group-title">{g.title}</h3>
                    <ul className="pr-tiles">
                        {g.items.map(r => <RecordTile key={r.key} record={r} range={range} />)}
                    </ul>
                </div>
            ))}
        </section>
    );
}

export default PersonalRecords;
