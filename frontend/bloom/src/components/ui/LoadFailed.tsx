import type { ReactNode } from "react";
import { CloudOff } from "lucide-react";
import EmptyState from "./EmptyState.tsx";
import Button from "./Button.tsx";

/** A page or card whose data didn't load: what failed in one line, and a way to try again. */
function LoadFailed({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
    return (
        <div role="alert">
            <EmptyState variant="block" icon={<CloudOff size={20} />} action={<Button variant="soft" onClick={onRetry}>Try again</Button>}>{children}</EmptyState>
        </div>
    );
}

export default LoadFailed;
