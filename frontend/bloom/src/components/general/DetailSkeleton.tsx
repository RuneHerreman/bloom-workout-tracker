import Skeleton from "./Skeleton.tsx";
import {t} from "../../i18n/index.ts";

/** Placeholder for an open log, in the shape it gets: title and date, the summary with its tiles, then exercise cards with sets. */
function DetailSkeleton() {
    return (
        <div className="detail-view log-detail-view detail-skeleton" role="status" aria-label={t("Loading")} aria-busy="true">
            <div className="detail-skeleton-head">
                <Skeleton width="14rem" height="1.5rem" />
                <Skeleton width="9rem" height="0.875rem" />
            </div>
            <div className="log-columns">
                <div className="log-side">
                    <div className="ui-card detail-skeleton-card detail-skeleton-summary">
                        <div className="ui-stat-grid">
                            {[0, 1, 2, 3].map(i => (
                                <div key={i} className="ui-stat">
                                    <Skeleton width="3rem" height="0.75rem" />
                                    <Skeleton width="4rem" height="1.1rem" />
                                </div>
                            ))}
                        </div>
                        <Skeleton width="60%" height="0.875rem" />
                    </div>
                </div>
                <div className="log-main">
                    {[3, 3].map((sets, i) => (
                        <div key={i} className="ui-card detail-skeleton-card">
                            <Skeleton width="10rem" height="1.1rem" />
                            <Skeleton width="7rem" height="0.75rem" />
                            <div className="detail-skeleton-sets">
                                {Array.from({ length: sets }, (_, s) => <Skeleton key={s} height="1.5rem" />)}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default DetailSkeleton;
