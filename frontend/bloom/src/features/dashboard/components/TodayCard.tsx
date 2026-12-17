import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import ProgressRing from "../../../components/viz/ProgressRing.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import type { DashboardTodayStyle } from "../../settings/types.ts";
import {t} from "../../../i18n/index.ts";
import { weekdayName } from "../../../i18n/index.ts";

export interface RingView {
    key: string;
    /** What it measures: "Calories", "Training". */
    label: string;
    /** 0..1 of the goal. */
    share: number;
    /** The big number in the ring. */
    main: string;
    /** Under the number: "kcal left", "of 3 days". */
    sub: string;
    to: string;
    state?: unknown;
    color?: string;
    /** Its number is still on its way: the ring is there, empty. */
    loading?: boolean;
}

export interface WeekView {
    /** Monday first. */
    days: boolean[];
    todayIndex: number;
    trained: number;
    goal: number;
}

const WEEKDAYS = Array.from({ length: 7 }, (_, day) => weekdayName(day, "narrow"));
const DAY_NAMES = Array.from({ length: 7 }, (_, day) => weekdayName(day));

function weekLine({ trained, goal, todayIndex }: WeekView): string {
    const left = goal - trained;
    if (left <= 0) return trained > goal ? t("{trained} days this week, {value} over your goal", { trained, value: trained - goal }) : t("Weekly goal reached");
    const daysLeft = 7 - todayIndex;
    return t("{left} more {value} to reach {goal}{value2}", { left, value: left === 1 ? t("day") : t("days"), goal, value2: left > daysLeft ? t(" (not this week)") : "" });
}

/** The top of the dashboard: today's rings (or bars), then this week's training days against the goal; `week` is null while it loads. */
function TodayCard({ rings, style, week }: { rings: RingView[]; style: DashboardTodayStyle; week: WeekView | null }) {
    return (
        <Card as="section" className="today-card" aria-labelledby="today-title" aria-busy={!week || rings.some(r => r.loading) || undefined}>
            <h2 id="today-title" className="sr-only">{t("Today")}</h2>
            {rings.length > 0 && (style === "Rings" ? (
                <ul className="today-rings" data-count={rings.length}>
                    {rings.map(r => (
                        <li key={r.key}>
                            <Link to={r.to} state={r.state} className="today-ring">
                                <ProgressRing value={r.loading ? 0 : r.share} color={r.color} size="lg" loading={r.loading}>
                                    {r.loading ? <span className="today-ring-bones"><Skeleton width="2.5rem" height="1rem" /><Skeleton width="1.75rem" height="0.5rem" /></span>
                                        : <><b>{r.main}</b><span>{r.sub}</span></>}
                                </ProgressRing>
                                <span className="today-ring-label">{r.label}</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : (
                <ul className="today-bars">
                    {rings.map(r => (
                        <li key={r.key}>
                            <Link to={r.to} state={r.state} className="today-bar">
                                <span className="today-bar-label">{r.label}</span>
                                <span className="today-bar-value">{r.loading ? <Skeleton width="5rem" height="1em" /> : <><b>{r.main}</b> {r.sub}</>}</span>
                                <span className={`today-bar-track${r.loading ? " skeleton-pulse" : ""}`} aria-hidden>
                                    <span style={{ width: `${r.loading ? 0 : Math.min(1, r.share) * 100}%`, background: r.color }} />
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ))}
            {!week ? (
                <div className="today-week">
                    <span className="today-week-text">
                        <span className="today-week-title">{t("Training this week")}</span>
                        <span className="today-week-line"><Skeleton width="9rem" height="1em" /></span>
                    </span>
                    <ol className="week-days skeleton-pulse" aria-hidden>{WEEKDAYS.map((d, i) => <li key={i}>{d}</li>)}</ol>
                </div>
            ) : (
                <Link to="/review/week" className="today-week">
                    <span className="today-week-text">
                        <span className="today-week-title">{t("Training this week")}</span>
                        <span className="today-week-line">{weekLine(week)}</span>
                    </span>
                    <ol className="week-days" aria-label={t("Days trained this week")}>
                        {WEEKDAYS.map((d, i) => (
                            <li key={i}
                                className={`${week.days[i] ? "done" : ""}${i === week.todayIndex ? " today" : ""}${i > week.todayIndex ? " later" : ""}`}
                                aria-label={`${DAY_NAMES[i]}${week.days[i] ? `: ${t("trained")}` : ""}`}>{d}</li>
                        ))}
                    </ol>
                </Link>
            )}
        </Card>
    );
}

export default TodayCard;
