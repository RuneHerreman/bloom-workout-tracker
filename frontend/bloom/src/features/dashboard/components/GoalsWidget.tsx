import EmptyState from "../../../components/ui/EmptyState.tsx";
import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import MoreLink from "../../../components/ui/MoreLink.tsx";
import GoalBar from "../../goals/components/GoalBar.tsx";
import type { GoalData } from "../../goals/api.ts";
import { useRememberedHeight } from "../../../hooks/useRememberedHeight.ts";
import { isBody, nowText, shortOutlook, sortGoals } from "../../goals/goalText.ts";
import {t} from "../../../i18n/index.ts";

const SHOWN = 3;

interface GoalsWidgetProps {
    /** Null while loading. */
    goals: GoalData[] | null;
    failed: boolean;
    titleOf: (g: GoalData) => string;
    /** Body weight and fat stay out of it ("Hide sensitive numbers"). */
    hideNumbers: boolean;
}

/** The goals you're working on: how far, and when you get there. */
function GoalsWidget({ goals, failed, titleOf, hideNumbers }: GoalsWidgetProps) {
    const open = sortGoals((goals ?? []).filter(g => g.status === "Active" || g.status === "Missed"));
    const { ref, height } = useRememberedHeight<HTMLDivElement>("goals", !!goals && !failed, 146);
    return (
        <Card className="goals-widget" aria-busy={!goals && !failed ? true : undefined}>
            <CardHeader title={t("Goals")} action={<MoreLink to="/insights">{open.length > SHOWN ? t("All {count} goals", { count: open.length }) : t("Goals")}</MoreLink>} />
            <div ref={ref}>
            {failed ? <EmptyState>{t("Couldn't load your goals.")}</EmptyState>
                    : !goals ? (
                        <div className="goal-rows" style={{ height, overflow: "hidden" }}>
                            {Array.from({ length: Math.max(1, Math.round(height / 50)) }, (_, i) => (
                                <div key={i} className="goal-bones"><Skeleton width="55%" height="0.85rem" /><Skeleton height="0.4rem" radius="var(--radius-round)" /><Skeleton width="35%" height="0.65rem" /></div>
                            ))}
                        </div>
                    )
                        : open.length === 0 ? <EmptyState>{t("Nothing you're working toward yet.")}{" "}<Link to="/insights" className="widget-link">{t("Set a goal")}</Link></EmptyState>
                            : (
                                <ul className="goal-rows">
                                    {open.slice(0, SHOWN).map(g => (
                                        <li key={g.id}>
                                            <span className="goal-row-head"><span>{titleOf(g)}</span><span>{Math.floor((g.progress?.done ?? 0) * 100)}%</span></span>
                                            <GoalBar done={g.progress?.done ?? 0} />
                                            <span className="goal-row-foot">
                                                <span>{hideNumbers && isBody(g.kind) ? "" : nowText(g).split(" · started")[0]}</span>
                                                <span>{shortOutlook(g)}</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
            </div>
        </Card>
    );
}

export default GoalsWidget;
