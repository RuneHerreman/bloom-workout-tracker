import EmptyState from "../../../components/ui/EmptyState.tsx";
import { useNavigate } from "react-router-dom";
import MoreLink from "../../../components/ui/MoreLink.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { formatWorkoutDate } from "../../../utils/workoutUtils.ts";
import type { LogEntryData } from "../transforms.ts";
import {t} from "../../../i18n/index.ts";

/** Recent sessions; the bar strip has one segment per exercise, coloured by type. */
/** Recent sessions shown (and skeleton rows). */
const RECENT_ROWS = 5;

function LogWidget({ entries = [], loading }: { entries?: LogEntryData[]; loading?: boolean }) {
    const navigate = useNavigate();
    const open = (id: string) => navigate(`/logbook/${id}`);

    return (
        <Card className="log-widget-card" aria-busy={loading || undefined}>
            <CardHeader title={t("Recent workouts")} action={<MoreLink to="/logbook">{t("View all")}</MoreLink>} />
            {loading ? <Skeleton height={`${RECENT_ROWS * 3.6}rem`} radius="var(--radius-md)" />
                : entries.length === 0
                    ? <EmptyState ghost="rows" rows={3}>{t("No workouts yet")}</EmptyState>
                    : (
                        <ul className="log-list">
                            {entries.map(e => (
                                <li key={e.id}>
                                    <button type="button" className="log-row" onClick={() => open(e.id)}>
                                        <span className="log-row-top">
                                            <span className="log-row-name">{e.name}</span>
                                            <span className="log-row-date">{formatWorkoutDate(new Date(e.date))}</span>
                                        </span>
                                        <span className="log-row-meta">
                                            {(e.exerciseTypes.length === 1 ? t("{count} exercise", { count: e.exerciseTypes.length }) : t("{count} exercises", { count: e.exerciseTypes.length }))}
                                        </span>
                                        <span className="log-bars" aria-hidden>
                                            {e.exerciseTypes.map((type, i) => <span key={i} className={`log-bar ${type}`} />)}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
        </Card>
    );
}

export default LogWidget;
