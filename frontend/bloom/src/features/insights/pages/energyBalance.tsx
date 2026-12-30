import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Scale } from "../../../components/icons/index.tsx";
import TimeChart, { type ChartSeries } from "../../../components/charts/TimeChart.tsx";
import Card from "../../../components/ui/Card.tsx";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import Legend from "../../../components/ui/Legend.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import EmptyState from "../../../components/ui/EmptyState.tsx";
import InsightNotes from "../components/InsightNotes.tsx";
import PageHeader from "../../../components/ui/PageHeader.tsx";
import StatGrid, { type Stat } from "../../../components/ui/StatGrid.tsx";
import MethodHint from "../../methods/MethodHint.tsx";
import PeriodSwitcher from "../../../components/ui/PeriodSwitcher.tsx";
import { isoWeekId } from "../../review/weeks.ts";
import { useSickSpans } from "../../sick-days/sickSpans.ts";
import { retryLoads, useLoad } from "../metric/useLoad.ts";
import MissingDetails from "../../body/MissingDetails.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { getEnergyBalance } from "../../food/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import type { EnergyDayData, EnergyWeekData } from "../../food/types.ts";
import { localToday } from "../../body/api.ts";
import { fmt, toPoints } from "./shared.ts";
import type { MetricDef } from "../metrics.ts";
import { locale, t } from "../../../i18n/index.ts";
import OverlayPicker from "../overlay/OverlayPicker.tsx";
import { readingText, useOverlay, type OverlayState } from "../overlay/useOverlay.ts";
import "../metric/metric.css";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HIDDEN = "•••";

const VERDICTS: Record<string, string> = { Deficit: t("Deficit"), Maintenance: t("Maintenance"), Surplus: t("Surplus") };

const mondayOf = (date: string) => shiftDate(date, -((new Date(`${date}T12:00:00`).getDay() + 6) % 7));
const weekdayShort = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { weekday: "short" });
const weekday = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric" });
const signedKcal = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v))}`;

function dayStat(d: EnergyDayData, hide: boolean, over: string | undefined): Stat {
    // What was eaten and burned is in the chart above, one tap away; here only what makes a day not count.
    return {
        label: weekday(d.date),
        value: d.balanceKcal == null ? "–" : hide ? HIDDEN : signedKcal(d.balanceKcal),
        unit: d.balanceKcal == null || hide ? undefined : "kcal",
        note: [d.inProgress ? t("In progress") : d.burnKcal != null && d.balanceKcal == null ? t("Food not complete") : null, over].filter(Boolean).join(" · ") || undefined,
    };
}

const DAY_MS = 86_400_000;
const NO_DAYS: string[] = [];

/** Eaten as bars (faint while the day's food isn't complete), burned as a dashed line: MacroFactor's view. */
const SERIES: ChartSeries[] = [
    { key: "ate", label: t("Eaten"), kind: "bars", color: "var(--chart-1)", stack: "food" },
    { key: "partial", label: t("Eaten so far"), kind: "bars", color: "var(--chart-1-wash)", stack: "food" },
    { key: "burned", label: t("Burned"), kind: "line", color: "var(--chart-2)", dashed: true },
];

function totals(w: EnergyWeekData, hide: boolean): Stat[] {
    const kcal = (label: string, v: number | null): Stat => ({
        label,
        value: v == null ? "–" : hide ? HIDDEN : fmt(v),
        unit: v == null || hide ? undefined : "kcal",
    });
    return [kcal(t("Eaten"), w.intakeKcal), kcal(t("Burned"), w.burnKcal)];
}

const weeklyKg = (w: EnergyWeekData, hide: boolean) =>
    w.weeklyKg == null ? "–" : hide ? HIDDEN : `${w.weeklyKg > 0 ? "+" : w.weeklyKg < 0 ? "−" : ""}${fmt(Math.abs(w.weeklyKg), 2)}`;

/** The week as a chart: the headline is the week's balance, a picked day swaps in its own. */
function WeekChart({ week, hide, over }: { week: EnergyWeekData; hide: boolean; over: OverlayState | null }) {
    const sick = useSickSpans(week.days[0]?.date, week.days.at(-1)?.date);
    const [selected, setSelected] = useState<number | null>(null);
    const onSelect = useCallback((i: number | null) => setSelected(i), []);
    const n = (v: number | null) => (v == null ? "–" : hide ? HIDDEN : fmt(v));
    const points = toPoints(week.days.map(d => d.date), {
        ate: week.days.map(d => (d.balanceKcal != null ? d.intakeKcal : null)),
        partial: week.days.map(d => (d.balanceKcal == null ? d.intakeKcal : null)),
        burned: week.days.map(d => d.burnKcal),
    });
    const day = selected != null ? week.days[selected] : null;
    const balance = (v: number | null) => ({ value: v == null ? "–" : hide ? HIDDEN : signedKcal(v), unit: v == null || hide ? undefined : "kcal" });
    return (
        <>
            <div aria-live="polite">
                <ChartReadout
                    rest={{ label: t("Balance per day"), ...balance(week.balanceKcal) }}
                    hovered={day ? { label: weekday(day.date), ...balance(day.balanceKcal) } : null}
                    side={day
                        ? { label: t("Ate · Burned"), value: `${n(day.intakeKcal)} · ${n(day.burnKcal)}` }
                        : { label: t("Expected change per week"), value: weeklyKg(week, hide), unit: week.weeklyKg == null || hide ? undefined : "kg" }}
                    behind={!over?.overlay ? undefined : selected != null ? { label: over.overlay.label, ...over.overlay.at(selected) }
                        : over.overlay.rest} />
            </div>
            <TimeChart points={points} span={DAY_MS} series={SERIES} selected={selected} onSelect={onSelect} fromZero hideValues={hide}
                height={200} ticks={points.map((p, i) => ({ t: p.t, label: weekdayShort(week.days[i].date) }))} activities={sick.spans} overlay={over?.overlay?.chart}
                label={[t("Eaten and burned per day. Use the arrow keys to read each day."), sick.label, over?.overlay && t("The grey line behind it is {name}.", { name: over.overlay.label })].filter(Boolean).join(" ")} />
            <Legend end={over && <OverlayPicker state={over} />} items={[
                { label: t("Eaten"), color: "var(--chart-1)", hint: t("A faint bar is a day whose food isn't complete yet; it doesn't count.") },
                { label: t("Burned"), color: "var(--chart-2)", kind: "dashed",
                    hint: week.anchored ? t("Resting energy, steps and workouts, checked against your weight trend.")
                        : t("Resting energy, steps and workouts. Not checked against your weight yet.") },
            ]} />
        </>
    );
}

/** /insights/energy-balance: one week's burn against its intake, day by day (#260). */
function EnergyBalancePage({ def }: { def: MetricDef }) {
    const { preferences } = usePreferences();
    const on = preferences.feedback.energyBalance;
    const hide = preferences.privacy.hideSensitiveNumbers;
    const [params, setParams] = useSearchParams();
    const today = localToday();
    const asked = params.get("week");
    const date = asked && DATE_RE.test(asked) && asked < today ? asked : today;
    const start = mondayOf(date);
    const { data, loading, error } = useLoad(on ? `energy-balance:${today}:${date}` : null, () => getEnergyBalance(today, date));
    const week = data?.weeks.at(-1);
    const over = useOverlay(week ? "energy-balance" : null, { starts: week?.days.map(d => d.date) ?? NO_DAYS, bucket: "Day", today });
    // Replaces the entry, so Back leaves the page. This week has no date in the address.
    const show = (day: string) => setParams(day < mondayOf(today) ? { week: day } : {}, { replace: true });

    return (
        <div className="metric-page">
            <PageHeader title={def.title} back={{ to: "/insights", label: t("Insights") }}
                actions={on && <PeriodSwitcher unit="week" value={isoWeekId(new Date(`${start}T00:00:00`)).replace("-", " ")}
                    onPrevious={() => show(shiftDate(start, -1))} onNext={() => show(shiftDate(start, 13))} nextDisabled={shiftDate(start, 7) > today}
                    jump={{ date: start, max: today, onPick: show }} />} />
            <div className="page-body reading metric-body">
                {!on || data === null ? <EmptyState variant="block" icon={<Scale size={20} />}>{t("The energy balance is turned off in Settings.")}</EmptyState>
                    : <>
                        {error ? <p className="metric-empty">{error}</p>
                            : loading || !data ? <div className="metric-chart-skeleton skeleton" aria-label={t("Loading")} />
                            : data.missing.length > 0 || !week ? (
                                <MissingDetails missing={data.missing} onSaved={retryLoads} />
                            ) : <>
                                <Card as="section" className="metric-panel" aria-label={t("Week")}>
                                    <CardHeader info={<MethodHint to="energy-balance" />}
                                        title={week.verdict ? VERDICTS[week.verdict] ?? week.verdict : t("No verdict yet")}
                                        subtitle={t("{count}/7 days complete", { count: week.countedDays })} />
                                    <WeekChart week={week} hide={hide} over={over} />
                                    <StatGrid stats={totals(week, hide)} />
                                </Card>
                                <Card as="section" className="metric-panel" aria-label={t("Days")}>
                                    <CardHeader title={t("Days")} />
                                    <StatGrid stats={week.days.map((d, i) => dayStat(d, hide, over?.overlay && d.date <= today ? `${over.overlay.label} ${readingText(over.overlay.at(i))}` : undefined))} />
                                </Card>
                            </>}
                    </>}
                <InsightNotes page="energy-balance" topic="Nutrition" max={2} reach />
            </div>
        </div>
    );
}

export default EnergyBalancePage;
