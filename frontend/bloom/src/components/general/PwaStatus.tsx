import { useRegisterSW } from "virtual:pwa-register/react";
import { WifiOff, X } from "../icons/index.tsx";
import { useOnlineStatus } from "../../hooks/useOnlineStatus.ts";
import {t} from "../../i18n/index.ts";

/**
 * App-wide PWA status: a non-blocking "new version" prompt (the service worker waits until the user
 * reloads, so a half-logged workout is never swapped out from under them) and an offline notice.
 */
function PwaStatus() {
    const online = useOnlineStatus();
    const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW();

    return (
        <>
            {!online && (
                <div className="offline-banner" role="status">
                    <WifiOff size={14} aria-hidden />
                    <span>{t("You're offline. Workouts you log are saved on this device and sync later.")}</span>
                </div>
            )}
            {needRefresh && (
                <div className="toast update-toast" role="status" aria-live="polite">
                    <span className="toast-message">{t("New version available")}</span>
                    <button type="button" className="toast-action" onClick={() => updateServiceWorker(true)}>
                        {t("Reload")}
                    </button>
                    <button type="button" className="toast-close" aria-label={t("Dismiss")} onClick={() => setNeedRefresh(false)}>
                        <X size={14} />
                    </button>
                </div>
            )}
        </>
    );
}

export default PwaStatus;
