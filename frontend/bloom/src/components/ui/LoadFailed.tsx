import type { ReactNode } from "react";
import { CloudOff } from "../icons/index.tsx";
import EmptyState from "./EmptyState.tsx";
import Button from "./Button.tsx";
import {t} from "../../i18n/index.ts";

/** A page or card whose data didn't load: what failed in one line, and a way to try again. */
function LoadFailed({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
    return (
        <div role="alert">
            <EmptyState variant="block" icon={<CloudOff size={20} />} action={<Button variant="soft" onClick={onRetry}>{t("Try again")}</Button>}>{children}</EmptyState>
        </div>
    );
}

export default LoadFailed;
