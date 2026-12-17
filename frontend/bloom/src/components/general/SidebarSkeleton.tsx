import Skeleton from "./Skeleton.tsx";
import {t} from "../../i18n/index.ts";

/** Placeholder rows for the feature sidebars (logbook, templates) while data loads: a dot, a name and a line under it. */
function SidebarSkeleton({ count = 6, withHeader = true }: { count?: number; withHeader?: boolean }) {
    return (
        <div className="sidebar-skeleton" role="status" aria-label={t("Loading")}>
            {withHeader && <Skeleton width="5.5rem" height="0.75rem" style={{ margin: "0.5rem 0" }} />}
            {Array.from({ length: count }, (_, i) => (
                <div key={i} className="sidebar-skeleton-card">
                    <Skeleton width="0.65rem" height="0.65rem" radius="0.2rem" />
                    <Skeleton width={`${55 + ((i * 17) % 35)}%`} height="0.8rem" />
                    <Skeleton width="70%" height="0.65rem" />
                </div>
            ))}
        </div>
    );
}

export default SidebarSkeleton;
