import { useMemo } from "react";
import { sameRange, type Range } from "../rangeStats.ts";
import { computeSplits, formatClock, formatPaceMinKm, isSpeedSport, paceMinKm, speedKmh, type Streams } from "../activityData.ts";

interface Props {
    streams: Streams;
    onCursor: (index: number | null) => void;
    selection: Range | null;
    onSelect: (range: Range | null) => void;
}

/**
 * Per-km splits with a pace bar. The HR and elevation columns are left out when there is no data.
 * Clicking a row (or pressing the button in its first cell, which is what keyboards use) selects that
 * split's stretch (#50); selecting it again clears it.
 */
function SplitsTable({ streams, onCursor, selection, onSelect }: Props) {
    const splits = useMemo(() => computeSplits(streams), [streams]);
    if (splits.length === 0) return null;

    const ride = isSpeedSport(streams.sport);
    const hasHr = splits.some(s => s.avgHr != null);
    const hasEle = splits.some(s => s.eleDeltaM != null);
    const fastest = Math.max(...splits.map(s => s.avgSpeedMps));

    return (
        <div className="activity-table-scroll" tabIndex={0} role="region" aria-label="Splits">
            <table className="activity-splits">
                <thead>
                    <tr>
                        <th scope="col">Km</th>
                        <th scope="col">{ride ? "Speed" : "Pace"}</th>
                        <th scope="col" className="activity-split-bar-col"><span className="sr-only">Relative effort</span></th>
                        <th scope="col">Time</th>
                        {hasEle && <th scope="col">Elev</th>}
                        {hasHr && <th scope="col">HR</th>}
                    </tr>
                </thead>
                <tbody>
                    {splits.map(s => {
                        // Bars are honest about differences: a 5 % slower km is a slightly shorter bar, not a tiny one.
                        const share = Math.max(0.15, 1 - (3 * (fastest - s.avgSpeedMps)) / fastest);
                        const partial = s.distanceM < 999;
                        const range = { start: s.startIdx, end: s.endIdx };
                        const selected = sameRange(selection, range);
                        const label = partial ? `${(s.km - 1 + s.distanceM / 1000).toFixed(2)}` : String(s.km);
                        return (
                            <tr key={s.km} className={selected ? "is-selected" : undefined} onClick={() => onSelect(selected ? null : range)}
                                onPointerEnter={e => { if (e.pointerType === "mouse") onCursor(Math.round((s.startIdx + s.endIdx) / 2)); }}
                                onPointerLeave={e => { if (e.pointerType === "mouse") onCursor(null); }}>
                                <th scope="row">
                                    <button type="button" className="activity-split-select" aria-pressed={selected} aria-label={`Select split ${label}`}>{label}</button>
                                </th>
                                <td>{ride ? speedKmh(s.avgSpeedMps).toFixed(1) : formatPaceMinKm(paceMinKm(s.avgSpeedMps))}</td>
                                <td className="activity-split-bar-col" aria-hidden="true">
                                    <span className="activity-split-bar" style={{ width: `${(share * 100).toFixed(0)}%` }} />
                                </td>
                                <td>{formatClock(s.seconds)}</td>
                                {hasEle && <td>{s.eleDeltaM == null ? "–" : `${s.eleDeltaM > 0 ? "+" : ""}${Math.round(s.eleDeltaM)}`}</td>}
                                {hasHr && <td>{s.avgHr == null ? "–" : Math.round(s.avgHr)}</td>}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

export default SplitsTable;
