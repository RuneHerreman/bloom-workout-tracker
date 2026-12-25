import { useEffect, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { localToday } from "../../body/api.ts";
import { projectWeight } from "../../food/api.ts";
import type { WeightProjectionData } from "../../food/types.ts";
import { AXIS_TICK, VizTooltip } from "../../insights/components/ChartParts.tsx";
import { niceAxis } from "../../insights/components/chartAxis.ts";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import Field from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import Legend from "../../../components/ui/Legend.tsx";
import LoadFailed from "../../../components/ui/LoadFailed.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Select from "../../../components/ui/Select.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import { locale, t } from "../../../i18n/index.ts";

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

const num = (n: number, d = 1) => n.toLocaleString(locale(), { maximumFractionDigits: d });
const fmtDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" });

interface Row { week: number; ends: string; mid: number; band: [number, number]; plan?: number }

/**
 * "If I eat X for N weeks (and run Y times more), where will I be?" (#305): the server's projection with its range,
 * next to the straight plan line the page already shows. Same answer the assistant gets from `what_if`.
 */
function WhatIfCard({ defaultIntake, planKgPerWeek }: { defaultIntake: number; planKgPerWeek: number }) {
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
        }, DEBOUNCE_MS);
        return () => { current = false; clearTimeout(timer); };
    }, [kcal, valid, weeks, kind, sessions, retry]);

    const rows: Row[] = projection?.weeks.map(w => ({
        week: w.week, ends: w.ends, mid: w.weightKg, band: [w.lowKg, w.highKg],
        plan: projection.startWeightKg + planKgPerWeek * w.week,
    })) ?? [];
    const last = rows[rows.length - 1];
    const values = rows.flatMap(r => [r.band[0], r.band[1], r.plan ?? r.mid]);
    const axis = values.length > 0 ? niceAxis(Math.min(...values), Math.max(...values)) : null;
    const formula = projection?.expenditureSource === "Formula";
    const change = projection?.training[0];
    const range = projection?.rangeSource === "Measured"
        ? t("The band is how much your own expenditure estimate and weight trend have scattered lately: about two in three outcomes land inside it.")
        : projection?.rangeSource === "Short"
            ? t("Under two weeks of expenditure data: the band is wide until there is more.")
            : t("With expenditure from the formula the band is wide.");

    return (
        <Card as="section" aria-label={t("What if")}>
            <CardHeader title={t("What if")} action={
                <InfoHint title={t("What if")} label={t("How is this worked out?")}>
                    <p>{t("Your weight follows the gap between what you eat and what you burn, and what you burn falls as you get lighter. The band is how much your own numbers have scattered.")}</p>
                    <MethodLink to="what-if" />
                </InfoHint>
            } />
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
            {projection && last && axis && (
                <>
                    <ChartReadout
                        rest={{ label: t("Now"), value: num(projection.startWeightKg), unit: "kg" }}
                        side={{ label: t("In {weeks} weeks", { weeks }), value: num(last.mid), unit: "kg" }} />
                    <p className="ui-field-hint">
                        {t("About {kg} kg by {date}, somewhere between {low} and {high} kg.", {
                            kg: num(last.mid), date: fmtDate(last.ends), low: num(last.band[0]), high: num(last.band[1]),
                        })}
                    </p>
                    <div className="viz-chart plan-chart" role="img"
                        aria-label={t("Weight if you eat {kcal} kcal a day: {from} kg now, about {to} kg in {weeks} weeks", { kcal: projection.intakeKcal, from: num(projection.startWeightKg), to: num(last.mid), weeks })}>
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={rows} margin={{ top: 10, right: 0, bottom: 0, left: 0 }}>
                                <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                                <XAxis dataKey="week" type="number" domain={[0, weeks]} tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8}
                                    tickFormatter={(w: number) => t("{count} wk", { count: w })} />
                                <YAxis orientation="right" domain={axis.domain} ticks={axis.ticks} tick={AXIS_TICK} tickLine={false} axisLine={false} width={36} />
                                <Tooltip
                                    cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                                    content={({ active, payload }) => {
                                        const r = payload?.[0]?.payload as Row | undefined;
                                        if (!active || !r) return null;
                                        return <VizTooltip title={fmtDate(r.ends)} rows={[
                                            { label: t("What if"), value: `${num(r.mid)} kg`, color: "var(--viz-1)" },
                                            { label: t("Range"), value: `${num(r.band[0])}–${num(r.band[1])} kg` },
                                        ]} />;
                                    }} />
                                <Area type="monotone" dataKey="band" stroke="none" fill="var(--viz-1)" fillOpacity={0.14} isAnimationActive={false} activeDot={false} />
                                <Line type="linear" dataKey="plan" stroke="var(--viz-axis)" strokeWidth={2} strokeDasharray="6 5" dot={false} activeDot={false} isAnimationActive={false} />
                                <Line type="monotone" dataKey="mid" stroke="var(--viz-1)" strokeWidth={2.25} strokeLinecap="round" dot={false}
                                    activeDot={{ r: 4.5, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 }} isAnimationActive={false} />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                    <Legend items={[
                        { label: t("What if"), color: "var(--viz-1)", kind: "line" },
                        { label: t("Range"), color: "color-mix(in srgb, var(--viz-1) 25%, transparent)" },
                        { label: t("Plan"), color: "var(--viz-axis)", kind: "dashed" as const },
                    ]} />
                    <p className="ui-field-hint">
                        {formula
                            ? t("Burning about {kcal} kcal a day, from the formula: there is not enough logged data yet, or the expenditure estimate is off.", { kcal: num(projection.expenditureKcal, 0) })
                            : t("Burning about {kcal} kcal a day, measured from your food and weight.", { kcal: num(projection.expenditureKcal, 0) })}
                        {change && change.sessionsPerWeek !== 0 && " " + (change.basis === "Sessions"
                            ? t("A session burns about {kcal} kcal, from your own sessions of this kind.", { kcal: change.kcalPerSession })
                            : t("A session burns about {kcal} kcal, a standard estimate: none of this kind logged.", { kcal: change.kcalPerSession }))}
                        {" "}{range}
                    </p>
                </>
            )}
        </Card>
    );
}

export default WhatIfCard;
