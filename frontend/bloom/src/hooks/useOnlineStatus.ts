import { useSyncExternalStore } from "react";

type Source = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/** Subscribes to the browser's online/offline events; returns an unsubscribe. */
export function subscribeToConnectivity(source: Source, onChange: () => void): () => void {
    source.addEventListener("online", onChange);
    source.addEventListener("offline", onChange);
    return () => {
        source.removeEventListener("online", onChange);
        source.removeEventListener("offline", onChange);
    };
}

/** False while the browser reports no network connection. */
export function useOnlineStatus(): boolean {
    return useSyncExternalStore(
        onChange => subscribeToConnectivity(window, onChange),
        () => navigator.onLine,
        () => true,
    );
}
