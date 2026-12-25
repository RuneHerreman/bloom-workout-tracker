import { SkeletonRows } from "./Skeleton.tsx";
import {t} from "../../i18n/index.ts";

/** The feature sidebars (logbook, templates) while they load: one block per row, as high and as far apart as the rows. */
function SidebarSkeleton({ count = 6 }: { count?: number }) {
    return <SkeletonRows count={count} height="3rem" gap="0.875rem" label={t("Loading")} />;
}

export default SidebarSkeleton;
