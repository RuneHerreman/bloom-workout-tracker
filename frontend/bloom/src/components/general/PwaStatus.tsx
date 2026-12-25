import { useRegisterSW } from "virtual:pwa-register/react";
import { WifiOff, X } from "../icons/index.tsx";
import { useOnlineStatus } from "../../hooks/useOnlineStatus.ts";
import { useServerReachable } from "../../utils/serverReachability.ts";
import {t} from "../../i18n/index.ts";

/**
 * App-wide PWA status: a non-blocking "new version" prompt (the service worker waits until the user
 * reloads, so a half-logged workout is never swapped out from under them) and an offline notice.
 */
function PwaStatus() {
    const online = useOnlineStatus();
    const reachable = useServerReachable();
    const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW();

    return (
        <>
            {!online && (
                <div className="offline-banner" role="status">
                    <WifiOff size={14} aria-hidden />
                    <span>{t("You're offline. Workouts you log are saved on this device and sync later.")}</span>
                </div>
            )}
            {online && !reachable && (
                <div className="offline-banner" role="status">
                    <WifiOff size={14} aria-hidden />
                    <span>{t("Can't reach Bloom, showing what's saved on this device. It reconnects by itself.")}</span>
                </div>
            )}
            {needRefresh && (
                <div className="toast update-toast" role="status" aria-live="polite">
                    <span className="toast-message">{t("New version available")}</span>
                    <button type="button" className="toast-action" onClick={() => updateServiceWorker(true)}>
                        <span className="ui-label">{t("Reload")}</span>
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
