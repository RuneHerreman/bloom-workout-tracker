import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "../../assets/css/insights-shared.css";
import "../../assets/css/dashboard-shared.css";
import "../../components/viz/viz.css";
import { getMe, lastUser, peekMe, updateTechnicalPoints } from "../auth/api.ts";
import type { User } from "../auth/api.ts";
import { getLogs, peekLogs } from "../logbook/api.ts";
import { searchExercises, peekExercises } from "../exercises/api.ts";
import { getTemplates, peekTemplates } from "../templates/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import Button from "../../components/general/ButtonComponent.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import { SkeletonTile } from "../../components/ui/MetricTile.tsx";
import LogWeightButton from "../body/LogWeightButton.tsx";
import { localToday } from "../body/api.ts";
import { PlusIcon, SlidersHorizontal } from "lucide-react";
import { formatDate } from "../../utils/workoutUtils.ts";
import Sparkline from "../../components/viz/Sparkline.tsx";
import MiniBars from "../../components/viz/MiniBars.tsx";
import { sleepParts, toNights } from "../insights/sleepStats.ts";
import ActivityWidget from "./components/ActivityWidget.tsx";
import KeyLiftsWidget from "./components/KeyLiftsWidget.tsx";
import TodayWidget from "./components/TodayWidget.tsx";
import MuscleFocusWidget from "./components/MuscleFocusWidget.tsx";
import LogWidget from "./components/LogWidget.tsx";
import TechnicalPointsWidget from "./components/TechnicalPointsWidget.tsx";
import MetricTile from "../../components/ui/MetricTile.tsx";
import YearRecapCard from "./components/YearRecapCard.tsx";
import InsightNotes from "../insights/components/InsightNotes.tsx";
import { metricPath } from "../insights/metrics.ts";
import DotGrid from "../../components/viz/DotGrid.tsx";
import TargetBar from "../../components/viz/TargetBar.tsx";
import DivergingBars from "../../components/viz/DivergingBars.tsx";
import DashSection from "./components/DashSection.tsx";
import TodayCard, { type RingView } from "./components/TodayCard.tsx";
import DashboardSettings from "./components/DashboardSettings.tsx";
import { readLast, writeLast } from "../../utils/lastSeen.ts";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import { fill, formatGrams, formatKcal } from "../food/foodMath.ts";
import type { DashboardCard, DashboardRing } from "../settings/types.ts";
import { CARD_BY_KEY, CARDS, SECTIONS, ringsToShow } from "./cards.ts";
import { lastDays, summarizeWeight, useDashboardData } from "./useDashboardData.ts";
import GoalsWidget from "./components/GoalsWidget.tsx";
import GoalNotice from "../goals/components/GoalNotice.tsx";
import type { GoalData } from "../goals/api.ts";
import { goalTitle, privateTitle } from "../goals/goalText.ts";
import {
    buildActivity, buildKeyLifts, buildMuscleFocus, buildRecentWorkouts, buildTrainingSeries, calculateDashboardStats, effortPerWeek, estimatedOneRepMax, formatVolume, suggestNext,
} from "./transforms.ts";
import "./dashboard.css";
import { locale } from "../../i18n/index.ts";

const SLEEP_GOAL_MIN = 8 * 60;
const STEPS_GOAL = 10_000;

const hoursMinutes = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m`;
/** "7:05": short enough to sit inside a ring. */
const clock = (min: number) => `${Math.floor(Math.round(min) / 60)}:${String(Math.round(min) % 60).padStart(2, "0")}`;

/** Cards whose tile is the short one: a number over a bar. */
const COMPACT = new Set<DashboardCard>(["Calories", "Protein", "Fat", "Carbs"]);

interface HealthKinds { sleep: boolean; steps: boolean; restingHr: boolean; hrv: boolean }
const NO_HEALTH: HealthKinds = { sleep: false, steps: false, restingHr: false, hrv: false };

/** The period a tile shows while it loads: the one it has with data, so only the chart and number arrive. */
const LOADING_PERIOD: Partial<Record<DashboardCard, string>> = {
    Workouts: "Last 8 weeks", Volume: "Last 8 weeks", WeekStreak: "Last 8 weeks", EstimatedOneRepMax: "Est. 1RM, 12 weeks", Effort: "Avg RIR, 8 weeks",
    TrainingDays: "Last 30 days", FoodLogging: "Last 30 days", WeighIns: "Last 30 days", WeightTrend: "Last 30 days",
    Calories: "Today", Protein: "Today", Fat: "Today", Carbs: "Today", ProteinPerKg: "Last 7 days",
    Expenditure: "Last 8 weeks", EnergyBalance: "Per day, 8 weeks", Sleep: "Last 7 nights", Steps: "Last 7 days", RestingHeartRate: "Last 7 days", Hrv: "Last 14 days",
};

function DashboardPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { preferences } = usePreferences();
    const { modules, dashboard, privacy, feedback } = preferences;
    const hideNumbers = privacy.hideSensitiveNumbers;
    const [user, setUser] = useState<User | null>(() => peekMe() ?? null);
    const [logs, setLogs] = useState<LoggedWorkout[] | null>(() => peekLogs() ?? null);
    const [exerciseList, setExerciseList] = useState<Exercise[] | null>(() => peekExercises() ?? null);
    const [templates, setTemplates] = useState<WorkoutTemplate[] | null>(() => peekTemplates() ?? null);
    const goalsOn = useFeature("goals");
    const [error, setError] = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    // The phone's + sheet sends "log weight" here: open its popover once.
    const [weightOpen] = useState(() => !!(location.state as { logWeight?: boolean } | null)?.logWeight);
    useEffect(() => {
        if (weightOpen) navigate(location.pathname, { replace: true, state: null });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        getMe().then(setUser).catch(() => null);
        getTemplates().then(setTemplates).catch(() => setTemplates(prev => prev ?? []));
        Promise.all([getLogs(), searchExercises()])
            .then(([l, e]) => { setLogs(l); setExerciseList(e); })
            .catch(e => setError(e instanceof Error ? e.message : "Failed to load dashboard"));
    }, []);

    const data = useDashboardData(user?.id ?? lastUser()?.id, { nutrition: modules.nutrition, healthData: modules.healthData, expenditure: feedback.expenditureEstimate, goals: goalsOn });
    const goals = data.goals ?? null;
    const goalsFailed = data.goals === null && goalsOn;

    const goal = (user ?? lastUser())?.activeDays || 3;
    const exercises = useMemo(() => Object.fromEntries((exerciseList ?? []).map(e => [e.id, e])), [exerciseList]);
    const titleOf = (g: GoalData) => (hideNumbers ? privateTitle : goalTitle)(g, exercises[g.exerciseId ?? ""]?.name);
    const stats = useMemo(() => (logs && exerciseList ? calculateDashboardStats(logs, goal) : null), [logs, exerciseList, goal]);
    const activity = useMemo(() => buildActivity(logs ?? []), [logs]);
    const lifts = useMemo(() => buildKeyLifts(logs ?? [], exercises, 3), [logs, exercises]);
    const focus = useMemo(() => buildMuscleFocus(logs ?? [], exercises), [logs, exercises]);
    const recent = useMemo(() => buildRecentWorkouts(logs ?? []), [logs]);
    const next = useMemo(() => suggestNext(templates ?? [], logs ?? [], exercises), [templates, logs, exercises]);
    const weight = useMemo(() => (data.body ? summarizeWeight(data.body) : null), [data.body]);
    const series = useMemo(() => buildTrainingSeries(logs ?? [], goal), [logs, goal]);
    const oneRepMax = useMemo(() => estimatedOneRepMax(logs ?? []), [logs]);
    const effort = useMemo(() => effortPerWeek(logs ?? []), [logs]);

    const today = localToday();
    const week = lastDays(7, today);
    const health = data.health;
    const sleepByDay = new Map((health?.sleep ?? []).map(s => [s.date, s.asleepMin]));
    const nightByDay = new Map(toNights(health?.sleep ?? []).map(n => [n.date, n]));
    const stepsByDay = new Map((health?.activity ?? []).filter(a => a.steps != null).map(a => [a.date, a.steps!]));
    const hrByDay = new Map((health?.heart ?? []).filter(h => h.restingHr != null).map(h => [h.date, h.restingHr!]));
    const hrvByDay = new Map((health?.heart ?? []).filter(h => h.hrvRmssdMs != null).map(h => [h.date, h.hrvRmssdMs!]));
    // Which health cards and rings there are follows from the data; until it's here, from what there was last time.
    const has = useMemo((): HealthKinds => (health === undefined ? readLast<HealthKinds>("health-kinds") ?? NO_HEALTH : {
        sleep: !!health?.sleep.length,
        steps: !!health?.activity.some(a => a.steps != null),
        restingHr: !!health?.heart.some(h => h.restingHr != null),
        hrv: !!health?.heart.some(h => h.hrvRmssdMs != null),
    }), [health]);
    useEffect(() => { if (health) writeLast("health-kinds", has); }, [health, has]);
    const trained = stats ? !!stats.lastWorkoutAt : readLast<boolean>("trained") ?? false;
    useEffect(() => { if (stats) writeLast("trained", !!stats.lastWorkoutAt); }, [stats]);
    const lastNight = sleepByDay.get(today) ?? sleepByDay.get(lastDays(2, today)[0]) ?? null;
    const latestHr = [...week].reverse().map(d => hrByDay.get(d)).find(v => v != null) ?? null;

    const startLog = () => navigate("/logbook", { state: { openStart: true } });
    const now = new Date();
    const monthName = now.toLocaleDateString(locale(), { month: "long" });
    const lastMonthName = new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString(locale(), { month: "long" });

    // ── Today: the rings ──
    const food = data.food;
    const ringAvailable = (r: DashboardRing) => {
        if (r === "Calories" || r === "Protein") return modules.nutrition;
        if (r === "Sleep") return modules.healthData && has.sleep;
        if (r === "Steps") return modules.healthData && has.steps;
        return true;
    };
    const ring = (r: DashboardRing): RingView => {
        const t = food?.targets ?? null;
        switch (r) {
            case "Calories": {
                const eaten = food?.totals.kcal ?? 0;
                const left = t ? t.kcal - eaten : null;
                return {
                    key: r, label: "Calories", to: "/food", share: t ? fill(eaten, t.kcal) : 0,
                    main: !food ? "–" : hideNumbers && t ? `${Math.round((eaten / t.kcal) * 100)}%` : formatKcal(left == null ? eaten : Math.abs(left)),
                    sub: !food ? "kcal" : hideNumbers && t ? "of target" : left == null ? "eaten" : left >= 0 ? "kcal left" : "kcal over",
                };
            }
            case "Protein": {
                const eaten = food?.totals.proteinG ?? 0;
                return {
                    key: r, label: "Protein", to: "/food", color: "var(--macro-protein)", share: t ? fill(eaten, t.proteinG) : 0,
                    main: food ? `${formatGrams(eaten)}` : "–", sub: t ? `of ${formatGrams(t.proteinG)} g` : "g",
                };
            }
            case "Training": {
                const trained = stats?.weekDays.filter(Boolean).length ?? 0;
                return {
                    key: r, label: "Training", to: "/review/week", color: "var(--cal-strength)", share: trained / goal,
                    main: `${trained}/${goal}`, sub: "days",
                };
            }
            case "Sleep":
                return {
                    key: r, label: "Sleep", to: metricPath("sleep"), color: "var(--viz-2)",
                    share: (lastNight ?? 0) / SLEEP_GOAL_MIN, main: lastNight == null ? "–" : clock(lastNight), sub: "hours",
                };
            case "Steps": {
                const steps = stepsByDay.get(today);
                return {
                    key: r, label: "Steps", to: metricPath("steps"), color: "var(--viz-3)",
                    share: (steps ?? 0) / STEPS_GOAL, main: steps?.toLocaleString("en-US") ?? "–", sub: "steps",
                };
            }
        }
    };
    const ringLoading = (r: DashboardRing) =>
        r === "Training" ? !stats : r === "Sleep" || r === "Steps" ? health === undefined : food === undefined;
    const rings = ringsToShow(dashboard.rings, ringAvailable).map(r => ({ ...ring(r), loading: ringLoading(r) }));

    // ── The cards ──
    const cardOn = (c: DashboardCard) => {
        const def = CARD_BY_KEY[c];
        // A card Bloom no longer has (Records, now the PRs page) may still be in saved settings.
        if (!def) return false;
        if (def.module && !modules[def.module]) return false;
        if (dashboard.hiddenCards.includes(c)) return false;
        // Health cards stay away until a source has sent something.
        if (c === "Sleep") return has.sleep;
        if (c === "Steps") return has.steps;
        if (c === "RestingHeartRate") return has.restingHr;
        if (c === "Hrv") return has.hrv;
        if (c === "EnergyBalance") return feedback.expenditureEstimate && data.expenditure !== null;
        if (c === "Expenditure") return feedback.expenditureEstimate && data.expenditure !== null;
        return true;
    };

    const thisWeek = (days: boolean[]) => days.slice(-1 - stats!.todayIndex).filter(Boolean).length;
    const month30 = lastDays(30, today);
    const weighed = new Set((data.body ?? []).map(e => e.date));
    const logged = new Set((data.foodDays ?? []).filter(d => d.entries > 0).map(d => d.date));
    const t = food?.targets ?? null;
    const nutrient = (key: "kcal" | "proteinG" | "fatG" | "carbsG", title: string, unit: string, color: string) => {
        const nutrientLink = metricPath(key === "kcal" ? "calories" : key === "proteinG" ? "protein" : "macros");
        return <MetricTile compact title={title} period="Today" to={nutrientLink}
            chart={<TargetBar value={food?.totals[key] ?? 0} target={t?.[key] ?? null} color={color} />}
            value={!food ? "–" : hideNumbers && key === "kcal" ? (t ? `${Math.round((food.totals.kcal / t.kcal) * 100)}` : "Hidden") : key === "kcal" ? formatKcal(food.totals.kcal) : formatGrams(food.totals[key])}
            unit={hideNumbers && key === "kcal" ? (t ? "% of target" : undefined) : unit} />;
    };

    /** A card that's still loading, in its final size: tiles show title and placeholders, wide widgets their own skeleton. */
    const skeletonCard = (c: DashboardCard): ReactNode => {
        switch (c) {
            case "UpNext": return <TodayWidget next={null} hasTemplates={false} loading />;
            case "Goals": return <GoalsWidget goals={null} failed={false} titleOf={titleOf} hideNumbers={hideNumbers} />;
            case "YearCalendar": return <ActivityWidget data={buildActivity([])} loading />;
            case "RecentWorkouts": return <LogWidget loading />;
            case "KeyLifts": return <KeyLiftsWidget lifts={[]} loading />;
            case "TrainingFocus": return <MuscleFocusWidget focus={{ muscles: [], untrained: [], strengthSessions: 0, cardioSessions: 0 }} loading />;
            case "TechniqueNotes": return <Card className="notes-widget" aria-busy="true"><CardHeader title="Technique notes" subtitle="Cues to keep in mind while you train" /><Skeleton height="13.4rem" radius="var(--radius-md)" /></Card>;
            default: return <SkeletonTile title={CARD_BY_KEY[c].label} period={LOADING_PERIOD[c]} compact={COMPACT.has(c)} />;
        }
    };

    /** The data a card draws hasn't arrived; each card waits for its own only. */
    const isLoading = (c: DashboardCard): boolean => {
        if (!stats) return true;
        switch (c) {
            case "UpNext": return templates === null;
            case "Calories": case "Protein": case "Fat": case "Carbs": return food === undefined;
            case "FoodLogging": return data.foodDays === undefined;
            case "WeighIns": case "WeightTrend": return data.body === undefined;
            case "ProteinPerKg": return data.foodDays === undefined || data.body === undefined || food === undefined;
            case "Expenditure": case "EnergyBalance": return data.expenditure === undefined;
            case "Sleep": case "Steps": case "RestingHeartRate": case "Hrv": return health === undefined;
            case "TechniqueNotes": return !user;
            default: return false;
        }
    };

    const renderCard = (c: DashboardCard): ReactNode => {
        if (!stats || isLoading(c)) return skeletonCard(c);
        switch (c) {
            case "UpNext": return <TodayWidget next={next} hasTemplates={!!templates?.length} />;
            case "Goals": return <GoalsWidget goals={goals} failed={goalsFailed} titleOf={titleOf} hideNumbers={hideNumbers} />;
            case "Workouts":
                return <MetricTile title="Workouts" period="Last 8 weeks" to={metricPath("workouts")}
                    chart={<MiniBars values={series.weeks.map(w => w.workouts)} target={goal} lastIsToday color="var(--cal-strength)" />}
                    value={stats.workoutsThisMonth} unit="this month" />;
            case "Volume": {
                const v = formatVolume(stats.volumeThisMonthKg);
                return <MetricTile title="Volume" period="Last 8 weeks" to={metricPath("volume")}
                    chart={<MiniBars values={series.weeks.map(w => w.volumeKg)} lastIsToday color="var(--cal-strength)" />}
                    value={v.value} unit={`${v.unit} this month`} />;
            }
            case "WeekStreak":
                return <MetricTile title="Week streak" period="Last 8 weeks" to={metricPath("workouts")}
                    chart={<MiniBars values={series.weeks.map(w => (w.atGoal ? 1 : null))} lastIsToday color="var(--cal-strength)" />}
                    value={stats.weekStreak} unit={stats.weekStreak === 1 ? "week" : "weeks"} />;
            case "EstimatedOneRepMax": {
                const name = oneRepMax ? exercises[oneRepMax.exerciseId]?.name ?? "Est. 1RM" : "Est. 1RM";
                return <MetricTile title={name} period="Est. 1RM, 12 weeks" to={metricPath("lifts", oneRepMax?.exerciseId)}
                    empty={oneRepMax ? undefined : "Train a lift twice"}
                    chart={<Sparkline values={(oneRepMax?.weeks ?? []).filter((v): v is number => v != null)} color="var(--cal-strength)" />}
                    value={oneRepMax ? oneRepMax.current.toFixed(1) : "–"} unit="kg" />;
            }
            case "Effort": {
                const last = [...effort].reverse().find((v): v is number => v != null);
                return <MetricTile title="Effort" period="Avg RIR, 8 weeks" to={metricPath("effort")}
                    empty={last == null ? "Log RIR on your sets" : undefined}
                    chart={<MiniBars values={effort} lastIsToday color="var(--viz-2)" />}
                    value={last?.toFixed(1)} unit="RIR" />;
            }
            case "TrainingDays":
                return <MetricTile title="Training" period="Last 30 days" to={metricPath("workouts")}
                    chart={<DotGrid days={series.days} color="var(--cal-strength)" />}
                    value={`${thisWeek(series.days)}/${goal}`} unit="this week" />;
            case "FoodLogging": {
                const days = month30.map(d => logged.has(d));
                return <MetricTile title="Food logging" period="Last 30 days" to={metricPath("calories")}
                    chart={<DotGrid days={days} color="var(--viz-3)" />} value={`${thisWeek(days)}/7`} unit="this week" />;
            }
            case "WeighIns": {
                const days = month30.map(d => weighed.has(d));
                return <MetricTile title="Weigh-ins" period="Last 30 days" to={metricPath("weight")}
                    chart={<DotGrid days={days} color="var(--viz-4)" />} value={`${thisWeek(days)}/7`} unit="this week" />;
            }
            case "Calories": return nutrient("kcal", "Calories", "kcal", "var(--primary-light)");
            case "Protein": return nutrient("proteinG", "Protein", "g", "var(--macro-protein)");
            case "Fat": return nutrient("fatG", "Fat", "g", "var(--macro-fat)");
            case "Carbs": return nutrient("carbsG", "Carbs", "g", "var(--macro-carbs)");
            case "YearCalendar": return <ActivityWidget data={activity} />;
            case "TechniqueNotes": return <TechnicalPointsWidget initialContent={user?.technicalPoints} onSave={updateTechnicalPoints} />;
            case "RecentWorkouts": return <LogWidget entries={recent} />;
            case "KeyLifts": return <KeyLiftsWidget lifts={lifts} />;
            case "TrainingFocus": return <MuscleFocusWidget focus={focus} />;
            case "Expenditure": {
                const e = data.expenditure;
                const line = (e?.weeks ?? []).map(w => w.expenditureKcal).filter((v): v is number => v != null);
                return <MetricTile title="Expenditure" period="Last 8 weeks" to={metricPath("expenditure")} chart={<Sparkline values={line} />}
                    value={!e ? "–" : hideNumbers ? "Hidden" : formatKcal(e.kcal)} unit={e && !hideNumbers ? "kcal" : undefined} />;
            }
            case "EnergyBalance": {
                const balance = (data.expenditure?.weeks ?? []).map(w =>
                    w.intakeKcal != null && w.expenditureKcal != null && w.completeDays > 0 ? w.intakeKcal - w.expenditureKcal : null);
                const last = [...balance].reverse().find((v): v is number => v != null);
                return <MetricTile title="Energy balance" period="Per day, 8 weeks" to={metricPath("energy-balance")}
                    empty={data.expenditure && last == null ? "Log a full week" : undefined}
                    chart={<DivergingBars values={balance} />}
                    value={last == null ? "–" : hideNumbers ? (last >= 0 ? "Surplus" : "Deficit") : `${last >= 0 ? "+" : "−"}${formatKcal(Math.abs(last))}`}
                    unit={last != null && !hideNumbers ? "kcal" : undefined} />;
            }
            case "ProteinPerKg": {
                const kg = weight?.trendKg ?? null;
                const byDay = new Map((data.foodDays ?? []).filter(d => d.entries > 0).map(d => [d.date, d.totals.proteinG]));
                const perKg = week.map(d => (kg && byDay.has(d) ? byDay.get(d)! / kg : null));
                const logged = perKg.filter((v): v is number => v != null);
                const avg7 = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
                return <MetricTile title="Protein per kg" period="Last 7 days" to={metricPath("protein-per-kg")}
                    empty={!kg ? "Log a weigh-in" : avg7 == null && data.foodDays ? "No food logged" : undefined}
                    chart={<MiniBars values={perKg} target={kg && t ? t.proteinG / kg : null} lastIsToday color="var(--macro-protein)" />}
                    value={avg7?.toFixed(1)} unit="g/kg" />;
            }
            case "Hrv": {
                const values = lastDays(14, today).map(d => hrvByDay.get(d)).filter((v): v is number => v != null);
                const latest = values[values.length - 1];
                return <MetricTile title="HRV" period="Last 14 days" to={metricPath("hrv")}
                    chart={<Sparkline values={values} color="var(--viz-3)" />} value={latest != null ? Math.round(latest) : "–"} unit="ms" />;
            }
            case "WeightTrend":
                return <MetricTile title="Weight trend" period="Last 30 days" to={metricPath("weight")}
                    empty={data.body && !weight ? "No weigh-ins yet" : undefined}
                    chart={weight ? <Sparkline values={weight.line} dots={weight.dots} color="var(--viz-4)" /> : null}
                    value={!weight ? "–" : hideNumbers ? "Hidden" : weight.trendKg.toFixed(1)} unit={weight && !hideNumbers ? "kg" : undefined} />;
            case "Sleep":
                return <MetricTile title="Sleep" period="Last 7 nights" to={metricPath("sleep")}
                    chart={<MiniBars values={week.map(d => sleepByDay.get(d) ?? null)} parts={sleepParts(week.map(d => nightByDay.get(d)))} target={SLEEP_GOAL_MIN} color="var(--viz-2)" />}
                    value={lastNight == null ? "–" : hoursMinutes(lastNight)} unit="last night" />;
            case "Steps":
                return <MetricTile title="Steps" period="Last 7 days" to={metricPath("steps")}
                    chart={<MiniBars values={week.map(d => stepsByDay.get(d) ?? null)} target={STEPS_GOAL} lastIsToday color="var(--viz-3)" />}
                    value={stepsByDay.get(today)?.toLocaleString("en-US") ?? "–"} unit="today" />;
            case "RestingHeartRate": {
                const values = week.map(d => hrByDay.get(d)).filter((v): v is number => v != null);
                return <MetricTile title="Resting HR" period="Last 7 days" to={metricPath("resting-hr")}
                    chart={<Sparkline values={values} color="var(--viz-4)" />} value={latestHr ?? "–"} unit="bpm" />;
            }
        }
    };

    const card = (c: DashboardCard) => {
        const content = renderCard(c);
        return content && <div key={c} className={`ui-tile-cell ui-tile-cell-${CARD_BY_KEY[c].size}`}>{content}</div>;
    };
    const pinned = dashboard.pinnedCards.filter(cardOn);

    return (
        <div className="dashboard">
            <PageHeader
                title="Dashboard"
                actions={
                    <>
                        <LogWeightButton initiallyOpen={weightOpen} />
                        <Button text="Log workout" icon={<PlusIcon size={15} />} style="green hide-on-phone" onClick={startLog} />
                        <button type="button" className="dash-settings-btn" aria-label="Dashboard settings" title="Dashboard settings" onClick={() => setSettingsOpen(true)}>
                            <SlidersHorizontal size={18} aria-hidden />
                        </button>
                    </>
                }
            />

            {error && <div className="error-banner" style={{ margin: "0 2rem" }}>{error}</div>}

            {(
                <div className="dashboard-body" aria-busy={!stats || undefined}>
                    {stats && goalsOn && <GoalNotice goals={goals ?? []} titleOf={titleOf} />}
                    {stats && stats.workoutsThisMonth === 0 && !stats.lastWorkoutAt && (
                        <Card className="dash-prompt">
                            <div>
                                <p className="dash-prompt-title">Log your first workout</p>
                                <p className="dash-prompt-text">Your stats, records and progress show up here once you log a session.</p>
                            </div>
                            <Button text="Log workout" icon={<PlusIcon size={15} />} style="green" onClick={startLog} />
                        </Card>
                    )}

                    <TodayCard rings={rings} style={dashboard.todayStyle}
                        week={stats && { days: stats.weekDays, todayIndex: stats.todayIndex, trained: stats.weekDays.filter(Boolean).length, goal }} />
                    {stats && stats.workoutsThisMonth === 0 && stats.lastWorkoutAt && (
                        <p className="dash-nudge">
                            No workouts yet in {monthName}. {stats.workoutsLastMonth > 0
                                ? `You trained ${stats.workoutsLastMonth} time${stats.workoutsLastMonth !== 1 ? "s" : ""} in ${lastMonthName}.`
                                : `Your last one was on ${formatDate(stats.lastWorkoutAt)}.`}
                        </p>
                    )}

                    {trained && <YearRecapCard now={now} />}
                    <InsightNotes max={1} />

                    {pinned.length > 0 && (
                        <DashSection id="dash-pinned" title="Pinned">{pinned.map(card)}</DashSection>
                    )}

                    {SECTIONS.filter(s => !s.module || modules[s.module]).map(s => {
                        const cards = CARDS.filter(c => c.section === s.key && cardOn(c.key) && !pinned.includes(c.key)).map(c => c.key);
                        return cards.length === 0 ? null : (
                            <DashSection key={s.key} id={`dash-${s.key}`} title={s.title} to={s.to} link={s.link}>
                                {cards.map(card)}
                            </DashSection>
                        );
                    })}
                </div>
            )}

            {settingsOpen && <DashboardSettings onClose={() => setSettingsOpen(false)} />}
        </div>
    );
}

export default DashboardPage;
