import { CloudCheck, CloudOff, TriangleAlert } from "../../../components/icons/index.tsx";
import {t} from "../../../i18n/index.ts";

/** Where a session logged here stands: only on this device, accepted by the server, or refused by it. */
export type SyncState = "pending" | "synced" | "failed";

const BADGES = {
    pending: { label: t("Saved on device"), title: t("Kept on this device. It syncs when you're back online."), Icon: CloudOff },
    synced: { label: t("Synced"), title: t("This session reached your account."), Icon: CloudCheck },
    failed: { label: t("Couldn't sync"), title: t("The server refused this session. Discard it and log it again."), Icon: TriangleAlert },
} as const;

function SyncBadge({ state, compact = false }: { state: SyncState; compact?: boolean }) {
    const { label, title, Icon } = BADGES[state];
    return (
        <span className={`draft-badge sync-badge ${state}`} title={title} role={compact ? undefined : "status"}>
            <Icon size={12} aria-hidden />
            {label}
        </span>
    );
}

export default SyncBadge;
