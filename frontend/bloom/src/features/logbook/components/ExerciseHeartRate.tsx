import { useRef, useState } from "react";
import { HeartPulse } from "../../../components/icons/index.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import TimeChart, { type ChartPoint } from "../../../components/charts/TimeChart.tsx";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import { clock, useWorkoutHr } from "../workoutHeartRate.ts";
import { indexNear } from "../setPeaks.ts";
import {t} from "../../../i18n/index.ts";

/** A minute either side of an exercise's first and last set peak. */
const MARGIN_S = 60;

/**
 * An exercise's slice of the recorded heart rate: a button with its sets' peak range in the card header that opens the
 * chart from just before its first set to just after its last, with each set's pin. Only once peaks are confirmed.
 */
function ExerciseHeartRate({ exerciseOrder, name }: { exerciseOrder: number; name: string }) {
    const hr = useWorkoutHr();
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState<number | null>(null);
    const ref = useRef<HTMLButtonElement>(null);
    // A drop set shares its set's peak (same moment): one tile and pin for both.
    const mine = (hr?.peaks ?? []).filter(p => p.exerciseOrder === exerciseOrder).sort((a, b) => a.setOrder - b.setOrder)
        .filter((p, i, all) => i === 0 || all[i - 1].second !== p.second);
    if (!hr || !mine.length) return null;

    const bpms = mine.map(p => hr.bpmOf(p.exerciseOrder, p.setOrder)).filter((b): b is number => b != null);
    const from = Math.min(...mine.map(p => p.second)) - MARGIN_S, to = Math.max(...mine.map(p => p.second)) + MARGIN_S;
    const slice = hr.points.filter(p => p.second >= from && p.second <= to);
    const points: ChartPoint[] = slice.map(p => ({ t: hr.start + p.second * 1000, values: { v: p.bpm } }));
    const range = bpms.length ? (Math.min(...bpms) === Math.max(...bpms) ? `${bpms[0]}` : `${Math.min(...bpms)}–${Math.max(...bpms)}`) : "–";
    const picked = selected != null ? points[selected] : null;

    return (
        <>
            <button ref={ref} type="button" className="exercise-hr-btn" aria-haspopup="dialog" aria-expanded={open}
                aria-label={t("{name} heart rate, set peaks {range} bpm", { name, range })} onClick={() => setOpen(true)}>
                <HeartPulse size={14} aria-hidden /><span className="ui-label">{range}</span>
            </button>
            {open && (
                <Sheet title={t("{name} · heart rate", { name })} anchor={ref} onClose={() => setOpen(false)} width={28} panelClassName="exercise-hr-sheet">
                    <div className="exercise-hr">
                        <ChartReadout
                            rest={{ label: t("Set peaks"), value: range, unit: "bpm" }}
                            hovered={picked ? { label: clock(picked.t), value: String(picked.values.v), unit: "bpm" } : null} />
                        {points.length > 1 && (
                            <TimeChart points={points} span={points[1].t - points[0].t} selected={selected} onSelect={setSelected} label={t("{name} heart rate", { name })} height={170}
                                ticks={[points[0], points[points.length - 1]].map(p => ({ t: p.t, label: clock(p.t) }))}
                                markers={mine.map((p, i) => ({ index: indexNear(slice, p.second), label: String(i + 1) }))}
                                series={[{ key: "v", label: t("Heart rate"), kind: "line", color: "var(--chart-1)", gaps: true }]} />
                        )}
                        {/* One small tile per set, numbered like the pins above. */}
                        <dl className="hr-set-tiles">
                            {mine.map((p, i) => (
                                <div key={p.setOrder} className="hr-set-tile">
                                    <dt className="hr-set-tile-label">{t("Set {value}", { value: i + 1 })}</dt>
                                    <dd className="hr-set-tile-value">{hr.bpmOf(p.exerciseOrder, p.setOrder) ?? "–"}<span> bpm</span></dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </Sheet>
            )}
        </>
    );
}

export default ExerciseHeartRate;
