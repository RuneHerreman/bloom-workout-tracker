import { useEffect, useState, type ReactNode } from "react";
import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { localToday } from "../../body/api.ts";
import { projectWeight } from "../../food/api.ts";
import type { WeightProjectionData } from "../../food/types.ts";
import { AXIS_TICK, VizTooltip } from "../../insights/components/ChartParts.tsx";
import { niceAxis } from "../../insights/components/chartAxis.ts";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import Graph from "../../../components/charts/Graph.tsx";
import { useEasedChart } from "../../../components/charts/motion.ts";
import Field from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import LoadFailed from "../../../components/ui/LoadFailed.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Select from "../../../components/ui/Select.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import { locale, t } from "../../../i18n/index.ts";
import { useRootScale } from "../../../hooks/useRootScale.ts";

const WEEKS = [4, 8, 12, 26];
const SESSIONS = [-2, -1, 0, 1, 2, 3];
/** The kinds the server knows (ActivityKind), most asked first. */
const KINDS = ["Running", "Strength", "Cycling", "Walking", "Swimming", "Rowing", "Hiking", "Elliptical"] as const;
type Kind = typeof KINDS[number];
const kindLabel = (k: Kind) => ({
    Running: t("Running"), Strength: t("Strength"), Cycling: t("Cycling"), Walking: t("Walking"),
    Swimming: t("Swimming"), Rowing: t("Rowing"), Hiking: t("Hiking"), Elliptical: t("Elliptical"),
})[k];
const DEBOUNCE_MS = 400;

const num = (n: number, d = 1) => n.toLocaleString("en-GB", { maximumFractionDigits: d });
const fmtDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" });

interface Row { week: number; ends: string; mid: number; band: [number, number]; plan?: number }

/**
 * "If I eat X for N weeks (and run Y times more), where will I be?" (#305): the server's projection with its range,
 * next to the straight plan line the page already shows. Same answer the assistant gets from `what_if`.
 */
function WhatIfDialog({ nowKg, defaultIntake, planKgPerWeek, onClose }: { nowKg: number; defaultIntake: number; planKgPerWeek: number; onClose: () => void }) {
    // The plan's intake until the person types their own: a new goal or rate moves it along.
    const [typed, setTyped] = useState<string | null>(null);
    const intake = typed ?? String(defaultIntake);
    const [weeks, setWeeks] = useState(8);
    const [kind, setKind] = useState<Kind>("Running");
    const [sessions, setSessions] = useState(0);
    const [projection, setProjection] = useState<WeightProjectionData | null>(null);
    const [failed, setFailed] = useState(false);
    const [retry, setRetry] = useState(0);

    const kcal = Number(intake.replace(",", "."));
    const valid = Number.isFinite(kcal) && kcal >= 800 && kcal <= 8000;

    useEffect(() => {
        if (!valid) return;
        let current = true;
        const timer = setTimeout(() => {
            projectWeight({ today: localToday(), intakeKcal: Math.round(kcal), weeks, training: sessions === 0 ? [] : [{ kind, sessionsPerWeek: sessions }] })
                .then(p => { if (current) { setProjection(p); setFailed(false); } })
                .catch(() => { if (current) setFailed(true); });
        }, projection ? DEBOUNCE_MS : 0);
        return () => { current = false; clearTimeout(timer); };
        // The first answer comes at once; only typing waits.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [kcal, valid, weeks, kind, sessions, retry]);

    const formula = projection?.expenditureSource === "Formula";
    const change = projection?.training[0];
    const range = projection?.rangeSource === "Measured"
        ? t("The band is how much your own expenditure estimate and weight trend have scattered lately: about two in three outcomes land inside it.")
        : projection?.rangeSource === "Short"
            ? t("Under two weeks of expenditure data: the band is wide until there is more.")
            : t("With expenditure from the formula the band is wide.");

    const hint = (
        <InfoHint title={t("How it's worked out")} label={t("How is this worked out?")}>
            <p>{t("Your weight follows the gap between what you eat and what you burn, and what you burn falls as you get lighter. The band is how much your own numbers have scattered.")}</p>
            {projection && <p>
                {formula
                    ? t("Burning about {kcal} kcal a day, from the formula: there is not enough logged data yet, or the expenditure estimate is off.", { kcal: num(projection.expenditureKcal, 0) })
                    : t("Burning about {kcal} kcal a day, measured from your food and weight.", { kcal: num(projection.expenditureKcal, 0) })}
                {change && change.sessionsPerWeek !== 0 && " " + (change.basis === "Sessions"
                    ? t("A session burns about {kcal} kcal, from your own sessions of this kind.", { kcal: change.kcalPerSession })
                    : t("A session burns about {kcal} kcal, a standard estimate: none of this kind logged.", { kcal: change.kcalPerSession }))}
                {" "}{range}
            </p>}
            <MethodLink to="what-if" />
        </InfoHint>
    );

    return (
        <Overlay title={t("Compare another plan")} onClose={onClose} panelClassName="what-if-panel">
            <div className="what-if-controls">
                <Field label={t("Eat a day")} error={valid || !intake.trim() ? undefined : t("Between 800 and 8,000 kcal.")}>
                    <Input inputMode="numeric" value={intake} suffix="kcal" onChange={e => setTyped(e.target.value)} />
                </Field>
                <Field label={t("For")}>
                    <Segmented label={t("Weeks ahead")} fill value={String(weeks)} onChange={w => setWeeks(Number(w))}
                        options={WEEKS.map(w => ({ value: String(w), label: t("{count} wk", { count: w }) }))} />
                </Field>
                <Field label={t("Training")}>
                    <Select aria-label={t("Kind of training")} value={kind} onChange={setKind}
                        options={KINDS.map(k => ({ value: k, label: kindLabel(k) }))} />
                </Field>
                <Field label={t("Sessions a week, more or fewer")}>
                    <Segmented label={t("Sessions a week, more or fewer")} fill value={String(sessions)} onChange={n => setSessions(Number(n))}
                        options={SESSIONS.map(n => ({ value: String(n), label: n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0" }))} />
                </Field>
            </div>

            {failed && <LoadFailed onRetry={() => setRetry(n => n + 1)}>{t("Couldn't work this out.")}</LoadFailed>}
            {projection ? <Chart projection={projection} nowKg={nowKg} planKgPerWeek={planKgPerWeek} hint={hint} />
                : !failed && <Graph loading label={t("Loading")} legend={legend()} />}
        </Overlay>
    );
}

const legend = () => [
    { label: t("This plan"), color: "var(--viz-1)", kind: "line" as const },
    { label: t("Range"), color: "color-mix(in srgb, var(--viz-1) 25%, transparent)" },
    { label: t("Your plan"), color: "var(--viz-axis)", kind: "dashed" as const },
];

/** Everything in it comes from the projection, so the number and the line change together. */
function Chart({ projection, nowKg, planKgPerWeek, hint }: { projection: WeightProjectionData; nowKg: number; planKgPerWeek: number; hint: ReactNode }) {
    const rem = useRootScale();
    // Both plans start at the weight the page shows, not at the server's own reading of today.
    const shift = nowKg - projection.startWeightKg;
    const rows: Row[] = projection.weeks.map(w => ({
        week: w.week, ends: w.ends, mid: w.weightKg + shift, band: [w.lowKg + shift, w.highKg + shift],
        plan: nowKg + planKgPerWeek * w.week,
    }));
    const last = rows[rows.length - 1], weeks = last.week;
    const values = rows.flatMap(r => [r.band[0], r.band[1], r.plan ?? r.mid]);
    const axis = niceAxis(Math.min(...values), Math.max(...values));
    const { rows: drawn, scale, moving } = useEasedChart(rows, { x: [0, weeks], y: axis.domain }, "week");

    return (
        <Graph legend={legend()} rest={{ label: t("Now"), value: num(nowKg), unit: "kg" }}
            side={{ label: t("In {weeks} weeks", { weeks }), value: num(last.mid), unit: `kg (${num(last.band[0])}–${num(last.band[1])})`, hint }}
            label={t("Weight if you eat {kcal} kcal a day: {from} kg now, about {to} kg in {weeks} weeks", { kcal: projection.intakeKcal, from: num(nowKg), to: num(last.mid), weeks })}>
            <ComposedChart data={drawn} margin={{ top: 10 * rem, right: 0, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                <XAxis height={30 * rem} dataKey="week" type="number" domain={scale.x} allowDataOverflow={moving} ticks={[1, 2, 3, 4].map(n => (weeks / 4) * n).filter(w => w <= scale.x[1])}
                    tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8 * rem} tickFormatter={(w: number) => t("{count} wk", { count: num(w, 0) })} />
                <YAxis orientation="right" domain={scale.y} allowDataOverflow={moving} ticks={axis.ticks.filter(y => y >= scale.y[0] && y <= scale.y[1])} tick={AXIS_TICK} tickLine={false} axisLine={false} width={36 * rem} />
                <Tooltip
                    cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                    content={({ active, payload }) => {
                        const r = payload?.[0]?.payload as Row | undefined;
                        if (!active || !r) return null;
                        return <VizTooltip title={fmtDate(r.ends)} rows={[
                            { label: t("This plan"), value: `${num(r.mid)} kg`, color: "var(--viz-1)" },
                            { label: t("Range"), value: `${num(r.band[0])}–${num(r.band[1])} kg` },
                        ]} />;
                    }} />
                <Area type="linear" dataKey="band" stroke="none" fill="var(--viz-1)" fillOpacity={0.14} isAnimationActive={false} activeDot={false} />
                <Line type="linear" dataKey="plan" stroke="var(--viz-axis)" strokeWidth={2 * rem} strokeDasharray="6 5" dot={false} activeDot={false} isAnimationActive={false} />
                <Line type="linear" dataKey="mid" stroke="var(--viz-1)" strokeWidth={2.25 * rem} strokeLinecap="round" dot={false}
                    activeDot={{ r: 4.5 * rem, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 * rem }} isAnimationActive={false} />
            </ComposedChart>
        </Graph>
    );
}

export default WhatIfDialog;
