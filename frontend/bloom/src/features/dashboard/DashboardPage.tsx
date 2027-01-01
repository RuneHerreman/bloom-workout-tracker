import { getCardioFuel } from "../cardio-fuel/api.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { daysUntil } from "../programs/programMath.ts";
import { cardioKmPerWeek } from "../races/raceMath.ts";
import { raceDate } from "../races/raceText.ts";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSickPeriods } from "../sick-days/api.ts";
import SickCard from "../sick-days/SickCard.tsx";
import "../../assets/css/insights-shared.css";
import "../../assets/css/dashboard-shared.css";
import "../../components/viz/viz.css";
import { getMe, lastUser, peekMe, updateTechnicalPoints } from "../auth/api.ts";
import type { User } from "../auth/api.ts";
import { getLogs, peekLogs } from "../logbook/api.ts";
import { searchExercises, peekExercises } from "../exercises/api.ts";
import { getTemplates, getUpNext, peekTemplates, peekUpNext, type GetUpNextOutput } from "../templates/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import Button from "../../components/ui/Button.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import { SkeletonTile } from "../../components/ui/MetricTile.tsx";
import LogWeightButton from "../body/LogWeightButton.tsx";
import { localToday } from "../body/api.ts";
import { Pencil, Plus as PlusIcon } from "../../components/icons/index.tsx";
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
import { lastNightPath, metricPath, strengthPath } from "../insights/metrics.ts";
import DotGrid from "../../components/viz/DotGrid.tsx";
import TargetBar from "../../components/viz/TargetBar.tsx";
import DivergingBars from "../../components/viz/DivergingBars.tsx";
import DashSection from "./components/DashSection.tsx";
import TodayCard, { type RingView } from "./components/TodayCard.tsx";
import DashboardEditor from "./components/DashboardEditor.tsx";
import TodaySettings from "./components/TodaySettings.tsx";
import { orderedCards } from "./arrange.ts";
import { useArrange } from "./useArrange.ts";
import { filledCards, type Facts } from "./filled.ts";
import { trains } from "../welcome/tracks.ts";
import { readLast, writeLast } from "../../utils/lastSeen.ts";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import { fill, formatGrams, formatKcal } from "../food/foodMath.ts";
import type { DashboardCard, DashboardRing } from "../settings/types.ts";
import { CARD_BY_KEY, SECTIONS, ringsToShow } from "./cards.ts";
import { lastDays, summarizeWeight, useDashboardData } from "./useDashboardData.ts";
import GoalsWidget from "./components/GoalsWidget.tsx";
import GoalNotice from "../goals/components/GoalNotice.tsx";
import type { GoalData } from "../goals/api.ts";
import { goalTitle, privateTitle } from "../goals/goalText.ts";
import {
    buildActivity, buildKeyLifts, buildMuscleFocus, buildRecentWorkouts, buildTrainingSeries, calculateDashboardStats, effortPerWeek, estimatedOneRepMax, formatVolume,
} from "./transforms.ts";
import "./dashboard.css";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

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
    Workouts: t("Last 8 weeks"), Volume: t("Last 8 weeks"), WeekStreak: t("Last 8 weeks"), EstimatedOneRepMax: t("Est. 1RM, 12 weeks"), Effort: t("Avg RIR, 8 weeks"),
    TrainingDays: t("Last 30 days"), FoodLogging: t("Last 30 days"), WeighIns: t("Last 30 days"), WeightTrend: t("Last 30 days"),
    Calories: t("Today"), Protein: t("Today"), Fat: t("Today"), Carbs: t("Today"), ProteinPerKg: t("Last 7 days"),
    Expenditure: t("Last 8 weeks"), EnergyBalance: t("Per day, 8 weeks"), Sleep: t("Last 7 nights"), Steps: t("Last 7 days"), RestingHeartRate: t("Last 7 days"), Hrv: t("Last 14 days"),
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
    const [upNext, setUpNext] = useState<GetUpNextOutput | null>(() => peekUpNext() ?? null);
    const goalsOn = useFeature("goals");
    const [error, setError] = useState<string | null>(null);
    const { layout, editing, setEditing, change } = useArrange();
    // The phone's + sheet sends "log weight" here: open its popover once.
    const [weightOpen] = useState(() => !!(location.state as { logWeight?: boolean } | null)?.logWeight);
    useEffect(() => {
        if (weightOpen) navigate(location.pathname, { replace: true, state: null });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        getMe().then(setUser).catch(() => null);
        getTemplates().then(setTemplates).catch(() => setTemplates(prev => prev ?? []));
        getUpNext().then(setUpNext).catch(() => setUpNext(prev => prev ?? { next: null }));
        Promise.all([getLogs(), searchExercises()])
            .then(([l, e]) => { setLogs(l); setExerciseList(e); })
            .catch(e => setError(e instanceof Error ? e.message : t("Failed to load dashboard")));
    }, [attempt]);

    const data = useDashboardData(user?.id ?? lastUser()?.id, { nutrition: modules.nutrition, healthData: modules.healthData, expenditure: feedback.expenditureEstimate, energy: feedback.energyBalance, goals: goalsOn });
    const goals = data.goals ?? null;
    const goalsFailed = data.goals === null && goalsOn;

    const { data: fuel, loading: racesLoading } = useLoad(modules.cardio ? "dashboard-races" : null, () => getCardioFuel().catch(() => null), undefined, true);
    const nextRace = fuel?.races.find(r => r.date >= localToday()) ?? null;

    const goal = (user ?? lastUser())?.activeDays || 3;
    const exercises = useMemo(() => Object.fromEntries((exerciseList ?? []).map(e => [e.id, e])), [exerciseList]);
    const titleOf = (g: GoalData) => (hideNumbers ? privateTitle : goalTitle)(g, exercises[g.exerciseId ?? ""]?.name);
    const sick = useSickPeriods();
    const stats = useMemo(() => (logs && exerciseList ? calculateDashboardStats(logs, goal, undefined, sick) : null), [logs, exerciseList, goal, sick]);
    const activity = useMemo(() => buildActivity(logs ?? []), [logs]);
    const lifts = useMemo(() => buildKeyLifts(logs ?? [], exercises, 3), [logs, exercises]);
    const focus = useMemo(() => buildMuscleFocus(logs ?? [], exercises), [logs, exercises]);
    const recent = useMemo(() => buildRecentWorkouts(logs ?? [], exercises), [logs, exercises]);
    const weight = useMemo(() => (data.body ? summarizeWeight(data.body) : null), [data.body]);
    const series = useMemo(() => buildTrainingSeries(logs ?? [], goal), [logs, goal]);
    const cardioWeeks = useMemo(() => cardioKmPerWeek(logs ?? [], localToday()), [logs]);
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
        if (r === "Training") return trained || trains(modules);
        return true;
    };
    const ring = (r: DashboardRing): RingView => {
        const entry = food?.targets ?? null;
        switch (r) {
            case "Calories": {
                const eaten = food?.totals.kcal ?? 0;
                const left = entry ? entry.kcal - eaten : null;
                return {
                    key: r, label: t("Calories"), to: "/food", share: entry ? fill(eaten, entry.kcal) : 0,
                    main: !food ? "–" : hideNumbers && entry ? `${Math.round((eaten / entry.kcal) * 100)}%` : formatKcal(left == null ? eaten : Math.abs(left)),
                    sub: !food ? "kcal" : hideNumbers && entry ? t("of target") : left == null ? t("eaten") : left >= 0 ? t("kcal left") : t("kcal over"),
                };
            }
            case "Protein": {
                const eaten = food?.totals.proteinG ?? 0;
                return {
                    key: r, label: t("Protein"), to: "/food", color: "var(--macro-protein)", share: entry ? fill(eaten, entry.proteinG) : 0,
                    main: food ? `${formatGrams(eaten)}` : "–", sub: entry ? t("of {value} g", { value: formatGrams(entry.proteinG) }) : "g",
                };
            }
            case "Training": {
                const trained = stats?.weekDays.filter(Boolean).length ?? 0;
                return {
                    key: r, label: t("Training"), to: "/review/week", color: "var(--cal-strength)", share: trained / goal,
                    main: `${trained}/${goal}`, sub: t("days"),
                };
            }
            case "Sleep":
                return {
                    key: r, label: t("Sleep"), to: lastNight == null ? metricPath("sleep") : lastNightPath(), color: "var(--viz-2)",
                    share: (lastNight ?? 0) / SLEEP_GOAL_MIN, main: lastNight == null ? "–" : clock(lastNight), sub: "hours",
                };
            case "Steps": {
                const steps = stepsByDay.get(today);
                return {
                    key: r, label: t("Steps"), to: metricPath("steps"), color: "var(--viz-3)",
                    share: (steps ?? 0) / STEPS_GOAL, main: steps?.toLocaleString("en-US") ?? "–", sub: t("steps"),
                };
            }
        }
    };
    const ringLoading = (r: DashboardRing) =>
        r === "Training" ? !stats : r === "Sleep" || r === "Steps" ? health === undefined : food === undefined;
    const rings = ringsToShow(dashboard.rings, ringAvailable).map(r => ({ ...ring(r), loading: ringLoading(r) }));

    // ── What there is to show ──
    // Known once everything arrived; until then, what there was last time (a first visit on this device shows placeholders).
    const settledAll = !racesLoading && !!stats && !!user && templates !== null && [food, data.foodDays, data.body, data.expenditure, data.energy, data.goals].every(p => p !== undefined);
    const facts: Facts | null = !settledAll ? readLast<Facts>("dashboard-facts") ?? null : {
        trained: !!stats.lastWorkoutAt,
        lifted: (logs ?? []).some(l => l.exercises.some(e => e.sets.some(s => s.type === "Strength"))),
        oneRepMax: !!oneRepMax,
        effort: effort.some(v => v != null),
        templates: !!templates.length || !!upNext?.next,
        notes: !!user.technicalPoints,
        goals: !!goals?.length,
        race: !!nextRace,
        fed: !!food?.totals.kcal || (data.foodDays ?? []).some(d => d.entries > 0),
        targets: !!food?.targets,
        weighed: !!data.body?.length,
        expenditure: data.expenditure?.kcal != null,
        balance: !!data.energy?.weeks.some(w => w.balanceKcal != null),
    };
    const factsKey = settledAll ? JSON.stringify(facts) : null;
    useEffect(() => { if (factsKey) writeLast("dashboard-facts", JSON.parse(factsKey)); }, [factsKey]);
    const filled = facts && filledCards(facts);

    // ── The cards ──
    const available = (c: DashboardCard) => {
        const def = CARD_BY_KEY[c];
        // A card Bloom no longer has (Records, now the PRs page) may still be in saved settings.
        if (!def) return false;
        if (def.module && !modules[def.module]) return false;
        if (filled?.[c] === false) return false;
        // Health cards stay away until a source has sent something.
        if (c === "Sleep") return has.sleep;
        if (c === "Steps") return has.steps;
        if (c === "RestingHeartRate") return has.restingHr;
        if (c === "Hrv") return has.hrv;
        if (c === "EnergyBalance") return feedback.energyBalance && data.energy !== null;
        if (c === "Expenditure") return feedback.expenditureEstimate && data.expenditure !== null;
        return true;
    };
    const cardOn = (c: DashboardCard) => !layout.hiddenCards.includes(c) && available(c);

    const thisWeek = (days: boolean[]) => days.slice(-1 - stats!.todayIndex).filter(Boolean).length;
    const month30 = lastDays(30, today);
    const weighed = new Set((data.body ?? []).map(e => e.date));
    const logged = new Set((data.foodDays ?? []).filter(d => d.entries > 0).map(d => d.date));
    const entry = food?.targets ?? null;
    const nutrient = (key: "kcal" | "proteinG" | "fatG" | "carbsG", title: string, unit: string, color: string) => {
        const nutrientLink = metricPath(key === "kcal" ? "calories" : key === "proteinG" ? "protein" : "macros");
        return <MetricTile compact title={title} period={t("Today")} to={nutrientLink}
            chart={<TargetBar value={food?.totals[key] ?? 0} target={entry?.[key] ?? null} color={color} />}
            value={!food ? "–" : hideNumbers && key === "kcal" ? (entry ? `${Math.round((food.totals.kcal / entry.kcal) * 100)}` : "Hidden") : key === "kcal" ? formatKcal(food.totals.kcal) : formatGrams(food.totals[key])}
            unit={hideNumbers && key === "kcal" ? (entry ? t("% of target") : undefined) : unit} />;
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
            case "TechniqueNotes": return <Card className="notes-widget" aria-busy="true"><CardHeader title={t("Technique notes")} /><Skeleton height="13.4rem" radius="var(--radius-md)" /></Card>;
            default: return <SkeletonTile title={CARD_BY_KEY[c].label} period={LOADING_PERIOD[c]} compact={COMPACT.has(c)} />;
        }
    };

    /** The data a card draws hasn't arrived; each card waits for its own only. */
    const isLoading = (c: DashboardCard): boolean => {
        if (!stats) return true;
        switch (c) {
            case "UpNext": return templates === null || upNext === null;
            case "Calories": case "Protein": case "Fat": case "Carbs": return food === undefined;
            case "FoodLogging": return data.foodDays === undefined;
            case "WeighIns": case "WeightTrend": return data.body === undefined;
            case "ProteinPerKg": return data.foodDays === undefined || data.body === undefined || food === undefined;
            case "Expenditure": return data.expenditure === undefined;
            case "EnergyBalance": return data.energy === undefined;
            case "Sleep": case "Steps": case "RestingHeartRate": case "Hrv": return health === undefined;
            case "TechniqueNotes": return !user;
            case "NextRace": return !nextRace;
            default: return false;
        }
    };

    // Kept here too, so the card still has them after editing the dashboard put it somewhere else.
    const saveNotes = async (technicalPoints: string) => {
        await updateTechnicalPoints(technicalPoints);
        setUser(u => u && { ...u, technicalPoints });
    };

    const renderCard = (c: DashboardCard): ReactNode => {
        if (!stats || isLoading(c)) return skeletonCard(c);
        switch (c) {
            case "UpNext": return <TodayWidget next={upNext?.next ?? null} hasTemplates={!!templates?.length} />;
            case "Goals": return <GoalsWidget goals={goals} failed={goalsFailed} titleOf={titleOf} hideNumbers={hideNumbers} />;
            case "Workouts":
                return <MetricTile title={t("Workouts")} period={t("Last 8 weeks")} to={metricPath("workouts")}
                    chart={<MiniBars values={series.weeks.map(w => w.workouts)} target={goal} lastIsToday color="var(--cal-strength)" />}
                    value={stats.workoutsThisMonth} unit={t("this month")} />;
            case "Volume": {
                const v = formatVolume(stats.volumeThisMonthKg);
                return <MetricTile title={t("Volume")} period={t("Last 8 weeks")} to={metricPath("volume")}
                    chart={<MiniBars values={series.weeks.map(w => w.volumeKg)} lastIsToday color="var(--cal-strength)" />}
                    value={v.value} unit={t("{unit} this month", { unit: v.unit })} />;
            }
            case "WeekStreak":
                return <MetricTile title={t("Week streak")} period={t("Last 8 weeks")} to={metricPath("workouts")}
                    chart={<MiniBars values={series.weeks.map(w => (w.atGoal ? 1 : null))} lastIsToday color="var(--cal-strength)" />}
                    value={stats.weekStreak} unit={stats.weekStreak === 1 ? t("week") : t("weeks")} />;
            case "EstimatedOneRepMax": {
                const name = oneRepMax ? exercises[oneRepMax.exerciseId]?.name ?? "Est. 1RM" : "Est. 1RM";
                return <MetricTile title={name} period={t("Est. 1RM, 12 weeks")} to={strengthPath(oneRepMax?.exerciseId, "e1rm")}
                    empty={oneRepMax ? undefined : t("Train a lift twice")}
                    chart={<Sparkline values={(oneRepMax?.weeks ?? []).filter((v): v is number => v != null)} color="var(--cal-strength)" />}
                    value={oneRepMax ? oneRepMax.current.toFixed(1) : "–"} unit="kg" />;
            }
            case "Effort": {
                const last = [...effort].reverse().find((v): v is number => v != null);
                return <MetricTile title={t("Effort")} period={t("Avg RIR, 8 weeks")} to={metricPath("effort")}
                    empty={last == null ? t("Log RIR or rate a workout") : undefined}
                    chart={<MiniBars values={effort} lastIsToday color="var(--viz-2)" />}
                    value={last?.toFixed(1)} unit="RIR" />;
            }
            case "NextRace": {
                const days = daysUntil(nextRace!.date, today);
                return <MetricTile title={nextRace!.name} period={raceDate(nextRace!.date)} to={`/races/${nextRace!.id}`}
                    chart={<MiniBars values={cardioWeeks} lastIsToday color="var(--cal-cardio)" />}
                    value={days} unit={days === 1 ? t("day to go") : t("days to go")} />;
            }
            case "TrainingDays":
                return <MetricTile title={t("Training")} period={t("Last 30 days")} to={metricPath("workouts")}
                    chart={<DotGrid days={series.days} color="var(--cal-strength)" />}
                    value={`${thisWeek(series.days)}/${goal}`} unit={t("this week")} />;
            case "FoodLogging": {
                const days = month30.map(d => logged.has(d));
                return <MetricTile title={t("Food logging")} period={t("Last 30 days")} to={metricPath("calories")}
                    chart={<DotGrid days={days} color="var(--viz-3)" />} value={`${thisWeek(days)}/7`} unit={t("this week")} />;
            }
            case "WeighIns": {
                const days = month30.map(d => weighed.has(d));
                return <MetricTile title={t("Weigh-ins")} period={t("Last 30 days")} to={metricPath("weight")}
                    chart={<DotGrid days={days} color="var(--viz-4)" />} value={`${thisWeek(days)}/7`} unit={t("this week")} />;
            }
            case "Calories": return nutrient("kcal", "Calories", "kcal", "var(--primary-light)");
            case "Protein": return nutrient("proteinG", "Protein", "g", "var(--macro-protein)");
            case "Fat": return nutrient("fatG", "Fat", "g", "var(--macro-fat)");
            case "Carbs": return nutrient("carbsG", "Carbs", "g", "var(--macro-carbs)");
            case "YearCalendar": return <ActivityWidget data={activity} />;
            case "TechniqueNotes": return <TechnicalPointsWidget initialContent={user?.technicalPoints} onSave={saveNotes} />;
            case "RecentWorkouts": return <LogWidget entries={recent} />;
            case "KeyLifts": return <KeyLiftsWidget lifts={lifts} />;
            case "TrainingFocus": return <MuscleFocusWidget focus={focus} />;
            case "Expenditure": {
                const e = data.expenditure;
                const line = (e?.weeks ?? []).map(w => w.expenditureKcal).filter((v): v is number => v != null);
                return <MetricTile title={t("Expenditure")} period={t("Last 8 weeks")} to={metricPath("expenditure")} chart={<Sparkline values={line} />}
                    value={!e ? "–" : hideNumbers ? "Hidden" : e.kcal == null ? "–" : formatKcal(e.kcal)} unit={e?.kcal != null && !hideNumbers ? "kcal" : undefined} />;
            }
            case "EnergyBalance": {
                const balance = (data.energy?.weeks ?? []).map(w => w.balanceKcal);
                const last = [...balance].reverse().find((v): v is number => v != null);
                return <MetricTile title={t("Energy balance")} period={t("Per day, 8 weeks")} to={metricPath("energy-balance")}
                    empty={data.energy && last == null ? t("Log a full week") : undefined}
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
                return <MetricTile title={t("Protein per kg")} period={t("Last 7 days")} to={metricPath("protein-per-kg")}
                    empty={!kg ? t("Log a weigh-in") : avg7 == null && data.foodDays ? t("No food logged") : undefined}
                    chart={<MiniBars values={perKg} target={kg && entry ? entry.proteinG / kg : null} lastIsToday color="var(--macro-protein)" />}
                    value={avg7?.toFixed(1)} unit="g/kg" />;
            }
            case "Hrv": {
                const values = lastDays(14, today).map(d => hrvByDay.get(d)).filter((v): v is number => v != null);
                const latest = values[values.length - 1];
                return <MetricTile title="HRV" period={t("Last 14 days")} to={metricPath("hrv")}
                    chart={<Sparkline values={values} color="var(--viz-3)" />} value={latest != null ? Math.round(latest) : "–"} unit="ms" />;
            }
            case "WeightTrend":
                return <MetricTile title={t("Weight trend")} period={t("Last 30 days")} to={metricPath("weight")}
                    empty={data.body && !weight ? t("No weigh-ins yet") : undefined}
                    chart={weight ? <Sparkline values={weight.line} dots={weight.dots} color="var(--viz-4)" /> : null}
                    value={!weight ? "–" : hideNumbers ? "Hidden" : weight.trendKg.toFixed(1)} unit={weight && !hideNumbers ? "kg" : undefined} />;
            case "Sleep":
                return <MetricTile title={t("Sleep")} period={t("Last 7 nights")} to={metricPath("sleep")}
                    chart={<MiniBars values={week.map(d => sleepByDay.get(d) ?? null)} parts={sleepParts(week.map(d => nightByDay.get(d)))} target={SLEEP_GOAL_MIN} color="var(--viz-2)" />}
                    value={lastNight == null ? "–" : hoursMinutes(lastNight)} unit={t("last night")} />;
            case "Steps":
                return <MetricTile title={t("Steps")} period={t("Last 7 days")} to={metricPath("steps")}
                    chart={<MiniBars values={week.map(d => stepsByDay.get(d) ?? null)} target={STEPS_GOAL} lastIsToday color="var(--viz-3)" />}
                    value={stepsByDay.get(today)?.toLocaleString("en-US") ?? "–"} unit={t("today")} />;
            case "RestingHeartRate": {
                const values = week.map(d => hrByDay.get(d)).filter((v): v is number => v != null);
                return <MetricTile title={t("Resting HR")} period={t("Last 7 days")} to={metricPath("resting-hr")}
                    chart={<Sparkline values={values} color="var(--viz-4)" />} value={latestHr ?? "–"} unit="bpm" />;
            }
        }
    };

    const card = (c: DashboardCard) => {
        const content = renderCard(c);
        return content && <div key={c} className={`ui-tile-cell ui-tile-cell-${CARD_BY_KEY[c].size}`}>{content}</div>;
    };
    const pinned = layout.pinnedCards.filter(cardOn);
    const order = orderedCards(layout.cardOrder);
    const sections = SECTIONS.filter(s => !s.module || modules[s.module]);

    const todayCard = <TodayCard rings={rings} style={dashboard.todayStyle}
        week={stats && { days: stats.weekDays, todayIndex: stats.todayIndex, trained: stats.weekDays.filter(Boolean).length, goal }} />;

    return (
        <div className={`dashboard${editing ? " editing" : ""}`}>
            <PageHeader
                title={editing ? t("Edit dashboard") : t("Dashboard")}
                actions={editing ? <Button variant="primary" autoFocus onClick={() => setEditing(false)}>{t("Done")}</Button> :
                    <>
                        <LogWeightButton initiallyOpen={weightOpen} />
                        <Button variant="primary" className="hide-on-phone" icon={<PlusIcon size={15} />} onClick={startLog}>{t("Log workout")}</Button>
                        {stats && <Button variant="ghost" iconOnly icon={<Pencil aria-hidden />} label={t("Edit dashboard")} onClick={() => setEditing(true)} />}
                    </>
                }
            />

            {error && !stats ? (
                <LoadFailed onRetry={() => { setError(null); setAttempt(n => n + 1); }}>{t("Couldn't load your dashboard.")}</LoadFailed>
            ) : (
                <div className="page-body sections dashboard-body" aria-busy={!stats || undefined}>
                    {!editing && <SickCard />}
                    {!editing && stats && goalsOn && <GoalNotice goals={goals ?? []} titleOf={titleOf} />}

                    {editing ? <div className="dash-edit-cell"><div inert>{todayCard}</div><TodaySettings /></div> : todayCard}
                    {!editing && stats && stats.workoutsThisMonth === 0 && stats.lastWorkoutAt && (
                        <p className="dash-nudge">
                            {t("No workouts yet in {monthName}.", { monthName })}{" "}{stats.workoutsLastMonth > 0
                                ? (stats.workoutsLastMonth === 1 ? t("You trained {count} time in {month}.", { count: stats.workoutsLastMonth, month: lastMonthName }) : t("You trained {count} times in {month}.", { count: stats.workoutsLastMonth, month: lastMonthName }))
                                : t("Your last one was on {value}.", { value: formatDate(stats.lastWorkoutAt) })}
                        </p>
                    )}

                    {!editing && trained && <YearRecapCard now={now} />}
                    {!editing && <InsightNotes page="dashboard" max={1} />}

                    {editing && <DashboardEditor layout={layout} onChange={change} sections={sections} available={available} renderCard={renderCard} />}
                    {!editing && pinned.length > 0 && (
                        <DashSection id="dash-pinned" title={t("Pinned")}>{pinned.map(card)}</DashSection>
                    )}

                    {!editing && sections.map(s => {
                        const cards = order.filter(c => CARD_BY_KEY[c].section === s.key && cardOn(c) && !pinned.includes(c));
                        return cards.length === 0 ? null : (
                            <DashSection key={s.key} id={`dash-${s.key}`} title={s.title} to={s.to} link={s.link}>
                                {cards.map(card)}
                            </DashSection>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default DashboardPage;
