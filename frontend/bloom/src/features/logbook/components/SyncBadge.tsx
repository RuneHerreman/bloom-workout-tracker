import { CloudCheck, CloudOff, TriangleAlert } from "lucide-react";

/** Where a session logged here stands: only on this device, accepted by the server, or refused by it. */
export type SyncState = "pending" | "synced" | "failed";

const BADGES = {
    pending: { label: "Saved on device", title: "Kept on this device. It syncs when you're back online.", Icon: CloudOff },
    synced: { label: "Synced", title: "This session reached your account.", Icon: CloudCheck },
    failed: { label: "Couldn't sync", title: "The server refused this session. Discard it and log it again.", Icon: TriangleAlert },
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
