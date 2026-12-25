import Skeleton, { SkeletonRows } from "./Skeleton.tsx";
import {t} from "../../i18n/index.ts";

/** An open log on its way: a block for its title, its summary and each exercise. */
function DetailSkeleton() {
    return (
        <div className="detail-view log-detail-view" role="status" aria-label={t("Loading")} aria-busy="true">
            <Skeleton width="14rem" height="2.75rem" radius="var(--radius-lg)" />
            <div className="log-columns">
                <div className="log-side"><Skeleton height="10rem" radius="var(--radius-lg)" /></div>
                <div className="log-main"><SkeletonRows count={2} height="13rem" gap="1rem" /></div>
            </div>
        </div>
    );
}

export default DetailSkeleton;
