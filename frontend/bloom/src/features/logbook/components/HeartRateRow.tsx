import { useMemo, useState } from "react";
import { Check, ChevronDown, RotateCcw } from "lucide-react";
import TimeChart, { type ChartPoint } from "../../../components/charts/TimeChart.tsx";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import Button from "../../../components/ui/Button.tsx";
import { useLoad } from "../../insights/metric/useLoad.ts";
import { getZones } from "../../zones/api.ts";
import { ZONE_NAMES, zoneColourVar, zoneOf } from "../../zones/zones.ts";
import { sourceLabel } from "../../activity-inbox/inboxFilters.ts";
import type { GetWorkoutHeartRateOutput, LoggedWorkout } from "../api.ts";
import { bpmNear, guessPeaks, indexNear, withDropSets, type LoggedSetRef, type SetPeak, type SetRef } from "../setPeaks.ts";
import { clock } from "../workoutHeartRate.ts";

const OPEN_KEY = "bloom.log.heartRateOpen";
const readOpen = () => { try { return localStorage.getItem(OPEN_KEY) === "1"; } catch { return false; } };

interface HeartRateRowProps {
    log: LoggedWorkout;
    hr: GetWorkoutHeartRateOutput | undefined;
    loading: boolean;
    /** Per-set heart rate is on: the chart shows the sets' peaks to check and confirm. */
    perSet: boolean;
    /** The strength sets of the saved log in logged order (warm-ups and drop sets too), with a name for each. */
    sets: (LoggedSetRef & { name: string })[];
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
    const tiles = useMemo(() => sets.filter(s => s.marker !== "WarmUp" && s.marker !== "DropSet"), [sets]);
    const [draft, setDraft] = useState<SetPeak[] | null>(null);
    const shown = draft ?? (peaks.length ? peaks : guess);
    const [armed, setArmed] = useState<number | null>(null);
    const [saving, setSaving] = useState(false);
    const confirmed = !draft && peaks.length > 0;
    const placing = perSet && tiles.length > 0 && raw.length > 1;
    const peakOf = (s: SetRef) => shown.find(p => p.exerciseOrder === s.exerciseOrder && p.setOrder === s.setOrder);

    function place(index: number) {
        if (armed == null) return;
        const s = tiles[armed];
        const second = raw[index].second;
        setDraft([...shown.filter(p => p !== peakOf(s)), { exerciseOrder: s.exerciseOrder, setOrder: s.setOrder, second }]);
        setArmed(armed + 1 < tiles.length ? armed + 1 : null);
    }
    async function confirm() {
        setSaving(true);
        try { await onConfirm(withDropSets(sets, shown)); setDraft(null); setArmed(null); }
        finally { setSaving(false); }
    }

    const closed = [avg != null && `avg ${avg}`, hr?.maxBpm != null && `max ${hr.maxBpm}`].filter(Boolean).join(" · ");
    return (
        <>
            <button type="button" className="log-summary-disclosure" aria-expanded={open} onClick={toggle}>
                <span>Heart rate</span>
                <span className="log-summary-disclosure-names">{closed ? `${closed} bpm` : facts}</span>
                <ChevronDown size={16} aria-hidden />
            </button>
            {open && (
                <div className="log-hr">
                    <ChartReadout
                        rest={{ label: "Average", value: avg != null ? String(avg) : "–", unit: "bpm" }}
                        hovered={picked ? { label: clock(picked.t), value: String(picked.values.v), unit: bounds ? `bpm · ${ZONE_NAMES[zoneOf(bounds, picked.values.v!)]}` : "bpm" } : null}
                        side={hr?.maxBpm != null ? { label: "Highest", value: String(hr.maxBpm), unit: "bpm" } : undefined} />
                    {points.length > 1 ? (
                        <TimeChart points={points} span={step} selected={selected} onSelect={setSelected} label="Heart rate during the workout" height={placing ? 190 : 160}
                            ticks={points.filter((_, i) => i % tickEvery === 0).map(p => ({ t: p.t, label: clock(p.t) }))}
                            onOpen={placing ? place : undefined}
                            markers={placing ? tiles.flatMap((s, i) => { const p = peakOf(s); return p ? [{ index: indexNear(raw, p.second), label: String(i + 1), active: armed === i }] : []; }) : undefined}
                            series={[{ key: "v", label: "Heart rate", kind: "line", color: "var(--chart-1)", gaps: true,
                                zones: bounds ? { bounds, colors: ZONE_NAMES.map((_, i) => zoneColourVar(i)) } : undefined }]} />
                    ) : !loading && (
                        <p className="log-hr-note">No heart-rate readings stored for this session.</p>
                    )}
                    {placing && (
                        <div className="log-hr-sets">
                            <p className="log-hr-note" aria-live="polite">
                                {armed != null ? `Tap the peak of set ${armed + 1} (${tiles[armed].name}) on the chart.`
                                    : confirmed ? "Each set's peak is confirmed. Tap a set to move it."
                                        : "Bloom matched the peaks to your sets in order. Tap a set to move its pin, then confirm."}
                            </p>
                            <div className="hr-set-tiles" role="group" aria-label="Sets">
                                {tiles.map((s, i) => {
                                    const p = peakOf(s);
                                    const bpm = p ? bpmNear(raw, p.second) : null;
                                    return (
                                        <button key={`${s.exerciseOrder}:${s.setOrder}`} type="button" aria-pressed={armed === i}
                                            className="hr-set-tile" title={s.name} onClick={() => setArmed(armed === i ? null : i)}>
                                            <span className="hr-set-tile-label">Set {i + 1}</span>
                                            <span className="hr-set-tile-value">{bpm ?? "–"}<span> bpm</span></span>
                                        </button>
                                    );
                                })}
                            </div>
                            {!confirmed && (
                                <span className="log-hr-actions">
                                    {draft && <Button size="sm" variant="ghost" icon={<RotateCcw aria-hidden />} onClick={() => { setDraft(null); setArmed(null); }}>Reset</Button>}
                                    <Button size="sm" variant="soft" icon={<Check aria-hidden />} busy={saving} onClick={confirm}>Looks right</Button>
                                </span>
                            )}
                        </div>
                    )}
                    <p className="log-hr-note">{facts}</p>
                </div>
            )}
        </>
    );
}

export default HeartRateRow;
