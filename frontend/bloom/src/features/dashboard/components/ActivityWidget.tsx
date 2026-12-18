import { useLayoutEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import type { ActivityData, ActivityKind } from "../transforms.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";
import { weekdayName } from "../../../i18n/index.ts";
import { atLocalMidnight } from "../../../utils/localDay.ts";

const KIND_LABEL: Record<ActivityKind, string> = {
    none: t("Rest day"), future: "", strength: "Strength", cardio: "Cardio", both: t("Strength and cardio"),
};

const DAY_LABELS = Array.from({ length: 7 }, (_, day) => day % 2 === 0 && day < 5 ? weekdayName(day, "short") : "");

/** A year of training, one square per day, weeks as columns (Monday on top). */
function ActivityWidget({ data, loading }: { data: ActivityData; loading?: boolean }) {
    const navigate = useNavigate();
    const scrollRef = useRef<HTMLDivElement>(null);

    // On narrow screens the map scrolls sideways: start at the most recent weeks.
    useLayoutEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollLeft = el.scrollWidth;
    }, []);

    return (
        <Card className="activity-widget" aria-busy={loading || undefined}>
            <CardHeader
                title={t("Last 12 months")}
                subtitle={loading ? "\u00a0" : t("{total} workouts · {perWeek} a week", { total: data.total, perWeek: data.perWeek })}
                action={
                    <ul className="activity-legend" aria-label={t("Legend")}>
                        <li><span className="activity-cell" data-kind="strength" />{t("Strength")}</li>
                        <li><span className="activity-cell" data-kind="cardio" />{t("Cardio")}</li>
                        <li><span className="activity-cell" data-kind="both" />{t("Both")}</li>
                    </ul>
                }
            />
            {/* While loading the map is drawn empty, which is exactly as tall as the filled one. */}
            <div className="activity-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label={t("Training activity by month")}>
                    <div className="activity-map">
                        {data.months.map(m => (
                            <span key={m.column} className="activity-month" style={{ gridColumn: m.column + 2 }}>{m.label}</span>
                        ))}
                        {DAY_LABELS.map((d, r) => (
                            <span key={r} className="activity-day" style={{ gridRow: r + 2 }}>{d}</span>
                        ))}
                        {data.weeks.map((week, c) => week.map((day, r) => {
                            const clickable = !!day.logId;
                            const label = day.kind === "future" ? undefined : `${atLocalMidnight(day.date).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" })}: ${day.names.length ? day.names.join(", ") : KIND_LABEL[day.kind]}`;
                            return (
                                <span
                                    key={day.date}
                                    className={`activity-cell${clickable ? " clickable" : ""}`}
                                    data-kind={day.kind}
                                    style={{ gridColumn: c + 2, gridRow: r + 2 }}
                                    title={label}
                                    onClick={clickable ? () => navigate(`/logbook/${day.logId}`) : undefined}
                                />
                            );
                        }))}
                    </div>
                </div>
        </Card>
    );
}

export default ActivityWidget;
