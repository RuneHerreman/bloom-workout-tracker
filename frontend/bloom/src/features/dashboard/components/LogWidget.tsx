import EmptyState from "../../../components/ui/EmptyState.tsx";
import MoreLink from "../../../components/ui/MoreLink.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import KindIcon from "../../../components/ui/KindIcon.tsx";
import ListCard, { ListCardItem } from "../../../components/ui/ListCard.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { relativeDate } from "../../../utils/workoutUtils.ts";
import type { RecentWorkout } from "../transforms.ts";
import {t} from "../../../i18n/index.ts";

/** Recent sessions shown (and skeleton rows). */
const RECENT_ROWS = 5;

/** Recent sessions, as the logbook lists them, with the one number each is about. */
function LogWidget({ entries = [], loading }: { entries?: RecentWorkout[]; loading?: boolean }) {
    return (
        <Card className="log-widget-card" aria-busy={loading || undefined}>
            <CardHeader title={t("Recent workouts")} action={<MoreLink to="/logbook">{t("View all")}</MoreLink>} />
            {loading ? <Skeleton height={`${RECENT_ROWS * 3.4}rem`} radius="var(--radius-md)" />
                : entries.length === 0
                    ? <EmptyState ghost="rows" rows={3}>{t("No workouts yet")}</EmptyState>
                    : (
                        <ListCard flat label={t("Recent workouts")}>
                            {entries.map(e => (
                                <ListCardItem key={e.id} to={`/logbook/${e.id}`} leading={<KindIcon kind={e.kind} exercise={e.cardio} />}
                                    trailing={e.value && <span className="ui-row-value"><b>{e.value}</b>{e.unit && ` ${e.unit}`}</span>}>
                                    <span className="ui-row-title">{e.name || t("Untitled workout")}</span>
                                    <span className="ui-row-sub">{[relativeDate(e.date), e.done].filter(Boolean).join(" · ")}</span>
                                </ListCardItem>
                            ))}
                        </ListCard>
                    )}
        </Card>
    );
}

export default LogWidget;
