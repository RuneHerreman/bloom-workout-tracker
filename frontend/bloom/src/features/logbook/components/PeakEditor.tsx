import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, RotateCcw } from "../../../components/icons/index.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import TimeChart, { type ChartPoint } from "../../../components/charts/TimeChart.tsx";
import Button from "../../../components/ui/Button.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import { ZONE_NAMES, zoneColourVar } from "../../zones/zones.ts";
import { bpmNear, indexNear, type HrPoint, type SetPeak, type SetRef } from "../setPeaks.ts";
import { tileLabel, type HrTile } from "../setTiles.ts";
import { clock } from "../workoutHeartRate.ts";
import {t} from "../../../i18n/index.ts";

/** Seconds shown either side of an exercise's sets when zoomed in. */
const MARGIN_S = 150;

interface PeakEditorProps {
    tiles: HrTile[];
    points: HrPoint[];
    /** When the recording started (ms). */
    start: number;
    /** The peaks to start from: the saved ones or Bloom's guess. */
    initial: SetPeak[];
    /** Bloom's guess, for Reset. */
    guess: SetPeak[];
    /** The set to start on (an index into `tiles`). */
    startAt: number;
    bounds: number[] | null;
    onSave: (peaks: SetPeak[]) => Promise<void>;
    onClose: () => void;
}

/**
 * Checking which heart-rate peak was which set, one set at a time: a large chart (zoomed to the exercise by default),
 * "Bench Press · Set 2 · 60 kg × 4, tap its peak", and the sets below to jump between. Wide dialog on desktop, full
 * height on a phone.
 */
function PeakEditor({ tiles, points, start, initial, guess, startAt, bounds, onSave, onClose }: PeakEditorProps) {
    const [peaks, setPeaks] = useState<SetPeak[]>(initial);
    const [step, setStep] = useState(Math.min(Math.max(0, startAt), tiles.length - 1));
    const [zoom, setZoom] = useState<"exercise" | "session">("exercise");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<number | null>(null);

    const current = tiles[step];
    const same = (a: SetRef, b: SetRef) => a.exerciseOrder === b.exerciseOrder && a.setOrder === b.setOrder;
    const peakOf = (s: SetRef) => peaks.find(p => same(p, s));

    // The exercise's stretch: from its first pin to its last (or the neighbours' pins when it has none yet).
    const slice = useMemo(() => {
        if (zoom === "session") return points;
        const own = tiles.filter(entry => entry.exerciseOrder === current.exerciseOrder).map(entry => peakOf(entry)?.second).filter((s): s is number => s != null);
        if (!own.length) return points;
        const from = Math.min(...own) - MARGIN_S, to = Math.max(...own) + MARGIN_S;
        const cut = points.filter(p => p.second >= from && p.second <= to);
        return cut.length > 2 ? cut : points;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- peaks move pins, not the window: re-zoom per exercise only
    }, [zoom, points, current.exerciseOrder]);

    const chart: ChartPoint[] = slice.map(p => ({ t: start + p.second * 1000, values: { v: p.bpm } }));
    const step_ = chart.length > 1 ? chart[1].t - chart[0].t : 60_000;
    const tickEvery = Math.max(1, Math.round(chart.length / 5));
    const inView = (second: number) => second >= slice[0].second && second <= slice[slice.length - 1].second;
    const markers = tiles.flatMap((entry, i) => {
        const p = peakOf(entry);
        if (!p || !inView(p.second)) return [];
        const mine = entry.exerciseOrder === current.exerciseOrder;
        if (zoom === "exercise" && !mine) return [];
        return [{ index: indexNear(slice, p.second), label: zoom === "session" ? String(i + 1) : String(entry.number), active: i === step }];
    });

    function place(index: number) {
        const second = slice[index].second;
        setPeaks([...peaks.filter(p => !same(p, current)), { exerciseOrder: current.exerciseOrder, setOrder: current.setOrder, second }]);
        if (step + 1 < tiles.length) setStep(step + 1);
    }
    async function save() {
        setSaving(true);
        setError(null);
        try { await onSave(peaks); onClose(); }
        catch { setError(t("Couldn't save the peaks. Try again.")); }
        finally { setSaving(false); }
    }

    const picked = selected != null ? chart[selected] : null;
    const currentPeak = peakOf(current);
    const groups = [...new Set(tiles.map(entry => entry.exerciseOrder))].map(order => tiles.filter(entry => entry.exerciseOrder === order));

    return (
        <Overlay title={t("Check set peaks")} onClose={onClose} panelClassName="overlay-panel-wide peak-editor-panel">
            <div className="peak-editor">
                <div className="peak-editor-step" aria-live="polite">
                    <div>
                        <p className="peak-editor-set">{tileLabel(current)}{current.detail && <span> · {current.detail}</span>}</p>
                        <p className="peak-editor-hint">
                            {picked ? t("{value} · {v} bpm", { value: clock(picked.t), v: picked.values.v ?? "–" }) : currentPeak ? t("Peak {bpm} bpm at {time}. Tap the chart to move it.", { bpm: bpmNear(points, currentPeak.second) ?? "–", time: clock(start + currentPeak.second * 1000) }) : t("Tap its peak on the chart.")}
                        </p>
                    </div>
                    <Segmented size="sm" label={t("Chart zoom")} value={zoom} onChange={setZoom}
                        options={[{ value: "exercise", label: t("This exercise") }, { value: "session", label: t("Whole session") }]} />
                </div>

                <TimeChart points={chart} span={step_} selected={selected} onSelect={setSelected} label={t("Heart rate, {value}", { value: tileLabel(current) })} height={300}
                    ticks={chart.filter((_, i) => i % tickEvery === 0).map(p => ({ t: p.t, label: clock(p.t) }))}
                    onOpen={place} markers={markers}
                    series={[{ key: "v", label: t("Heart rate"), kind: "line", color: "var(--chart-1)", gaps: true,
                        zones: bounds ? { bounds, colors: ZONE_NAMES.map((_, i) => zoneColourVar(i)) } : undefined }]} />

                <div className="peak-editor-nav">
                    <Button size="sm" variant="ghost" icon={<ChevronLeft aria-hidden />} disabled={step === 0} onClick={() => setStep(step - 1)}>{t("Back")}</Button>
                    <span className="peak-editor-count">{t("{value} of {count}", { value: step + 1, count: tiles.length })}</span>
                    <Button size="sm" variant="ghost" iconEnd={<ChevronRight aria-hidden />} disabled={step + 1 >= tiles.length} onClick={() => setStep(step + 1)}>{t("Next")}</Button>
                </div>

                <div className="peak-editor-groups">
                    {groups.map(g => (
                        <section key={g[0].exerciseOrder} className="peak-editor-group" aria-label={g[0].name}>
                            <h3>{g[0].name}</h3>
                            <div className="hr-set-tiles">
                                {g.map(entry => {
                                    const i = tiles.indexOf(entry);
                                    const p = peakOf(entry);
                                    return (
                                        <button key={entry.setOrder} type="button" className="hr-set-tile" aria-pressed={i === step} onClick={() => setStep(i)}
                                            aria-label={`${tileLabel(entry)}${p ? `, ${bpmNear(points, p.second) ?? "no"} bpm` : t(", no peak yet")}`}>
                                            <span className="hr-set-tile-label">{t("Set {number}", { number: entry.number })}</span>
                                            <span className="hr-set-tile-value">{p ? bpmNear(points, p.second) ?? "–" : "–"}<span> bpm</span></span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>

                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <div className="peak-editor-foot">
                    <Button size="sm" variant="ghost" icon={<RotateCcw aria-hidden />} onClick={() => { setPeaks(guess); setStep(0); }}>{t("Reset to Bloom's guess")}</Button>
                    <Button variant="primary" icon={<Check aria-hidden />} busy={saving} onClick={save}>{t("Looks right")}</Button>
                </div>
            </div>
        </Overlay>
    );
}

export default PeakEditor;
