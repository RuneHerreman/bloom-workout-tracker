import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import ProgressRing from "../../../components/viz/ProgressRing.tsx";
import type { DashboardTodayStyle } from "../../settings/types.ts";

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
}

export interface WeekView {
    /** Monday first. */
    days: boolean[];
    todayIndex: number;
    trained: number;
    goal: number;
}

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function weekLine({ trained, goal, todayIndex }: WeekView): string {
    const left = goal - trained;
    if (left <= 0) return trained > goal ? `${trained} days this week, ${trained - goal} over your goal` : "Weekly goal reached";
    const daysLeft = 7 - todayIndex;
    return `${left} more ${left === 1 ? "day" : "days"} to reach ${goal}${left > daysLeft ? " (not this week)" : ""}`;
}

/** The top of the dashboard: today's rings (or bars), then this week's training days against the goal. */
function TodayCard({ rings, style, week }: { rings: RingView[]; style: DashboardTodayStyle; week: WeekView | null }) {
    return (
        <Card as="section" className="today-card" aria-labelledby="today-title">
            <h2 id="today-title" className="sr-only">Today</h2>
            {rings.length > 0 && (style === "Rings" ? (
                <ul className="today-rings" data-count={rings.length}>
                    {rings.map(r => (
                        <li key={r.key}>
                            <Link to={r.to} state={r.state} className="today-ring">
                                <ProgressRing value={r.share} color={r.color} size="lg">
                                    <b>{r.main}</b>
                                    <span>{r.sub}</span>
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
                                <span className="today-bar-value"><b>{r.main}</b> {r.sub}</span>
                                <span className="today-bar-track" aria-hidden>
                                    <span style={{ width: `${Math.min(1, r.share) * 100}%`, background: r.color }} />
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ))}
            {week && (
                <Link to="/review/week" className="today-week">
                    <span className="today-week-text">
                        <span className="today-week-title">Training this week</span>
                        <span className="today-week-line">{weekLine(week)}</span>
                    </span>
                    <ol className="week-days" aria-label="Days trained this week">
                        {WEEKDAYS.map((d, i) => (
                            <li key={i}
                                className={`${week.days[i] ? "done" : ""}${i === week.todayIndex ? " today" : ""}${i > week.todayIndex ? " later" : ""}`}
                                aria-label={`${DAY_NAMES[i]}${week.days[i] ? ": trained" : ""}`}>{d}</li>
                        ))}
                    </ol>
                </Link>
            )}
        </Card>
    );
}

export default TodayCard;
