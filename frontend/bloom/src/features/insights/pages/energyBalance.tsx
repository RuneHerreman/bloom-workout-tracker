import { Link, useSearchParams } from "react-router-dom";
import { Scale } from "../../../components/icons/index.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import EmptyState from "../../../components/ui/EmptyState.tsx";
import PageHeader from "../../../components/ui/PageHeader.tsx";
import StatGrid, { type Stat } from "../../../components/ui/StatGrid.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import PeriodNav from "../metric/PeriodNav.tsx";
import { useLoad } from "../metric/useLoad.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { getEnergyBalance } from "../../food/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import type { EnergyDayData, EnergyWeekData } from "../../food/types.ts";
import { localToday } from "../../body/api.ts";
import { fmt } from "./shared.ts";
import type { MetricDef } from "../metrics.ts";
import { locale, t } from "../../../i18n/index.ts";
import "../metric/metric.css";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HIDDEN = "•••";

const VERDICTS: Record<string, string> = { Deficit: t("Deficit"), Maintenance: t("Maintenance"), Surplus: t("Surplus") };
const MISSING: Record<string, string> = { weight: t("your weight"), height: t("your height"), birthDate: t("your birth date") };

const mondayOf = (date: string) => shiftDate(date, -((new Date(`${date}T12:00:00`).getDay() + 6) % 7));
const weekday = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric" });
const signedKcal = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v))}`;

function dayStat(d: EnergyDayData, hide: boolean): Stat {
    const n = (v: number) => (hide ? HIDDEN : fmt(v));
    const notes = [
        d.burnKcal == null ? null : t("Burned {value}", { value: n(d.burnKcal) }),
        d.intakeKcal == null ? null : t("Ate {value}", { value: n(d.intakeKcal) }),
        d.inProgress ? t("In progress") : d.burnKcal != null && d.balanceKcal == null ? t("Food not complete") : null,
        d.estimated ? t("Estimate") : null,
    ].filter(Boolean);
    return {
        label: weekday(d.date),
        value: d.balanceKcal == null ? "–" : hide ? HIDDEN : signedKcal(d.balanceKcal),
        unit: d.balanceKcal == null || hide ? undefined : "kcal",
        note: notes.length ? notes.join(" · ") : undefined,
    };
}

function totals(w: EnergyWeekData, hide: boolean): Stat[] {
    const kcal = (label: string, v: number | null, signed = false): Stat => ({
        label,
        value: v == null ? "–" : hide ? HIDDEN : signed ? signedKcal(v) : fmt(v),
        unit: v == null || hide ? undefined : "kcal",
    });
    return [
        kcal(t("Eaten"), w.intakeKcal),
        kcal(t("Burned"), w.burnKcal),
        kcal(t("Balance per day"), w.balanceKcal, true),
        {
            label: t("Expected change per week"),
            value: w.weeklyKg == null ? "–" : hide ? HIDDEN : `${w.weeklyKg > 0 ? "+" : w.weeklyKg < 0 ? "−" : ""}${fmt(Math.abs(w.weeklyKg), 2)}`,
            unit: w.weeklyKg == null || hide ? undefined : "kg",
        },
    ];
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

    return (
        <div className="metric-page">
            <PageHeader title={def.title} back={{ to: "/insights", label: t("Insights") }} />
            <div className="metric-body">
                {!on || data === null ? <EmptyState variant="block" icon={<Scale size={20} />}>{t("The energy balance is turned off in Settings.")}</EmptyState>
                    : <>
                        <PeriodNav range="1W" from={start} to={shiftDate(start, 6)} today={today}
                            onEnd={end => setParams(end ? { week: end } : {}, { replace: true })} />
                        {error ? <p className="metric-empty">{error}</p>
                            : loading || !data ? <div className="metric-chart-skeleton skeleton" aria-label={t("Loading")} />
                            : data.missing.length > 0 || !week ? (
                                <EmptyState variant="block" icon={<Scale size={20} />}
                                    action={<Link className="widget-link" to="/profile/body">{t("Add it")}</Link>}>
                                    {t("To work out what you burn, Bloom needs {what}.", { what: data.missing.map(m => MISSING[m] ?? m).join(", ") })}
                                </EmptyState>
                            ) : <>
                                <Card as="section" className="metric-panel" aria-label={t("Week")}>
                                    <CardHeader
                                        title={week.verdict ? VERDICTS[week.verdict] ?? week.verdict : t("No verdict yet")}
                                        subtitle={week.verdict ? t("Based on {count} of 7 days", { count: week.countedDays })
                                            : t("{count} of 7 days with complete food; a verdict needs 4.", { count: week.countedDays })} />
                                    <StatGrid stats={totals(week, hide)} />
                                    {!week.anchored && <p className="metric-empty">{t("These numbers aren't checked against your weight yet.")}</p>}
                                    <MethodLink to="energy-balance" />
                                </Card>
                                <Card as="section" className="metric-panel" aria-label={t("Days")}>
                                    <CardHeader title={t("Days")} />
                                    <StatGrid stats={week.days.map(d => dayStat(d, hide))} />
                                </Card>
                            </>}
                    </>}
            </div>
        </div>
    );
}

export default EnergyBalancePage;
