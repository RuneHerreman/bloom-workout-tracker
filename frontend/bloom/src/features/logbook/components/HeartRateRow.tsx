import { useMemo, useState } from "react";
import { Check, ChevronDown, Crosshair } from "../../../components/icons/index.tsx";
import TimeChart, { type ChartPoint } from "../../../components/charts/TimeChart.tsx";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import Button from "../../../components/ui/Button.tsx";
import Skeleton, { SkeletonChart } from "../../../components/general/Skeleton.tsx";
import { useLoad } from "../../insights/metric/useLoad.ts";
import { getZones } from "../../zones/api.ts";
import { ZONE_NAMES, zoneColourVar, zoneOf } from "../../zones/zones.ts";
import { sourceLabel } from "../../activity-inbox/inboxFilters.ts";
import type { GetWorkoutHeartRateOutput, LoggedWorkout } from "../api.ts";
import { bpmNear, guessPeaks, indexNear, withDropSets, type SetPeak, type SetRef } from "../setPeaks.ts";
import { tileLabel, workingTiles, type HrSet } from "../setTiles.ts";
import PeakEditor from "./PeakEditor.tsx";
import { clock } from "../workoutHeartRate.ts";
import {t} from "../../../i18n/index.ts";

const OPEN_KEY = "bloom.log.heartRateOpen";
const readOpen = () => { try { return localStorage.getItem(OPEN_KEY) === "1"; } catch { return false; } };

interface HeartRateRowProps {
    log: LoggedWorkout;
    hr: GetWorkoutHeartRateOutput | undefined;
    loading: boolean;
    /** Per-set heart rate is on: the chart shows the sets' peaks to check and confirm. */
    perSet: boolean;
    /** The strength sets of the saved log in logged order (warm-ups and drop sets too), with a name for each. */
    sets: HrSet[];
    peaks: SetPeak[];
    onConfirm: (peaks: SetPeak[]) => Promise<void>;
}

/**
 * What the device recorded for this workout, as a row of the session summary like Muscles: closed it says the average
 * and highest; open it shows the heart rate over the session, coloured by zone. With per-set heart rate on, numbered
 * pins mark which peak Bloom thinks is which set: tap a set, then its peak, and confirm.
 */
function HeartRateRow({ log, hr, loading, perSet, sets, peaks, onConfirm }: HeartRateRowProps) {
    const rec = log.recording!;
    const [open, setOpen] = useState(readOpen);
    function toggle() {
        setOpen(!open);
        try { localStorage.setItem(OPEN_KEY, open ? "0" : "1"); } catch { /* private mode: just don't remember */ }
    }
    const zones = useLoad(open ? "hr-zones" : null, getZones);
    const bounds = zones.data ? zones.data.zones?.upperBounds ?? zones.data.automatic.upperBounds : null;
    const [selected, setSelected] = useState<number | null>(null);

    const start = new Date(rec.startedAt).getTime();
    const raw = useMemo(() => hr?.points ?? [], [hr]);
    const points: ChartPoint[] = raw.map(p => ({ t: start + p.second * 1000, values: { v: p.bpm } }));
    const step = points.length > 1 ? points[1].t - points[0].t : 60_000;
    const facts = [sourceLabel(rec.source), `${Math.round(rec.elapsedSeconds / 60)} min`, rec.kcal != null && `${rec.kcal} kcal`].filter(Boolean).join(" · ");
    const picked = selected != null ? points[selected] : null;
    const avg = hr?.avgBpm ?? rec.avgHeartRate;
    const tickEvery = Math.max(1, Math.round(points.length / 4));

    // Until you confirm, Bloom's guess: the biggest efforts, given to the sets in the order you logged them. Warm-ups use up
    // their own peak without a tile; a drop set shares its set's peak. Tiles and pins are for the other sets.
    const guess = useMemo(() => guessPeaks(sets, raw), [sets, raw]);
    const tiles = useMemo(() => workingTiles(sets), [sets]);
    const shown = peaks.length ? peaks : guess;
    const confirmed = peaks.length > 0;
    const placing = perSet && tiles.length > 0 && raw.length > 1;
    const peakOf = (s: SetRef) => shown.find(p => p.exerciseOrder === s.exerciseOrder && p.setOrder === s.setOrder);
    // The editor, opened on a set (an index into the tiles).
    const [editing, setEditing] = useState<number | null>(null);
    // The per-set tiles take a lot of room: folded once confirmed, open while there's still something to check.
    const [setsOpen, setSetsOpen] = useState<boolean | null>(null);
    const tilesShown = setsOpen ?? !confirmed;

    const closed = [avg != null && t("avg {avg}", { avg }), hr?.maxBpm != null && t("max {maxBpm}", { maxBpm: hr.maxBpm })].filter(Boolean).join(" · ");
    return (
        <>
            <button type="button" className="log-summary-disclosure" aria-expanded={open} onClick={toggle}>
                <span>{t("Heart rate")}</span>
                {/* Open, the readout under it says the same in big: the summary only names it while closed. */}
                <span className="log-summary-disclosure-names">{open ? "" : loading ? <Skeleton width="9rem" height="0.75rem" /> : closed ? `${closed} bpm` : facts}</span>
                <ChevronDown size={16} aria-hidden />
            </button>
            {open && (
                <div className="log-hr">
                    <ChartReadout
                        rest={{ label: t("Average"), value: avg != null ? String(avg) : "–", unit: "bpm" }}
                        hovered={picked ? { label: clock(picked.t), value: String(picked.values.v), unit: bounds ? `bpm · ${ZONE_NAMES[zoneOf(bounds, picked.values.v!)]}` : "bpm" } : null}
                        side={hr?.maxBpm != null ? { label: t("Highest"), value: String(hr.maxBpm), unit: "bpm" } : undefined} />
                    {points.length > 1 ? (
                        <TimeChart points={points} span={step} selected={selected} onSelect={setSelected} label={t("Heart rate during the workout")} height={placing ? 190 : 160}
                            ticks={points.filter((_, i) => i % tickEvery === 0).map(p => ({ t: p.t, label: clock(p.t) }))}
                            markers={placing ? tiles.flatMap(s => { const p = peakOf(s); return p ? [{ index: indexNear(raw, p.second), label: String(s.number) }] : []; }) : undefined}
                            series={[{ key: "v", label: t("Heart rate"), kind: "line", color: "var(--chart-1)", gaps: true,
                                zones: bounds ? { bounds, colors: ZONE_NAMES.map((_, i) => zoneColourVar(i)) } : undefined }]} />
                    ) : loading ? <SkeletonChart height={perSet && tiles.length > 0 ? "11.875rem" : "10rem"} /> : (
                        <p className="ui-field-hint">{t("No heart-rate readings stored for this session.")}</p>
                    )}
                    {placing && (
                        <div className="log-hr-sets">
                            {!confirmed && <p className="ui-field-hint">{t("Bloom matched the peaks to your sets in order. Check them before they count.")}</p>}
                            <button type="button" className="log-summary-disclosure log-hr-sets-toggle" aria-expanded={tilesShown} onClick={() => setSetsOpen(!tilesShown)}>
                                <span>{t("Set peaks")}</span>
                                <span className="log-summary-disclosure-names">{t("{count} sets", { count: tiles.length })}{confirmed ? t(" · confirmed") : ""}</span>
                                <ChevronDown size={16} aria-hidden />
                            </button>
                            {/* Grouped per exercise, numbered within it like the exercise card: "Bench Press", Set 1, Set 2… */}
                            {tilesShown && [...new Set(tiles.map(entry => entry.exerciseOrder))].map(order => (
                                <section key={order} className="peak-editor-group" aria-label={tiles.find(entry => entry.exerciseOrder === order)!.name}>
                                    <h3>{tiles.find(entry => entry.exerciseOrder === order)!.name}</h3>
                                    <div className="hr-set-tiles">
                                        {tiles.filter(entry => entry.exerciseOrder === order).map(entry => {
                                            const p = peakOf(entry);
                                            const bpm = p ? bpmNear(raw, p.second) : null;
                                            return (
                                                <button key={entry.setOrder} type="button" className="hr-set-tile" onClick={() => setEditing(tiles.indexOf(entry))}
                                                    aria-label={bpm == null ? t("{tile}, no bpm. Check its peak", { tile: tileLabel(entry) }) : t("{tile}, {bpm} bpm. Check its peak", { tile: tileLabel(entry), bpm })}>
                                                    <span className="hr-set-tile-label">{t("Set {number}", { number: entry.number })}</span>
                                                    <span className="hr-set-tile-value">{bpm ?? "–"}<span> bpm</span></span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </section>
                            ))}
                            <div className="log-hr-actions">
                                {confirmed && <span className="log-hr-confirmed"><Check size={14} aria-hidden />{" "}{t("Confirmed")}</span>}
                                <Button size="sm" variant={confirmed ? "ghost" : "soft"} icon={<Crosshair aria-hidden />} onClick={() => setEditing(0)}>
                                    {confirmed ? t("Edit peaks") : t("Check set peaks")}
                                </Button>
                            </div>
                        </div>
                    )}
                    {editing != null && placing && (
                        <PeakEditor tiles={tiles} points={raw} start={start} initial={shown} guess={guess} startAt={editing} bounds={bounds}
                            onSave={next => onConfirm(withDropSets(sets, next))} onClose={() => setEditing(null)} />
                    )}
                    <p className="ui-field-hint">{facts}</p>
                </div>
            )}
        </>
    );
}

export default HeartRateRow;
