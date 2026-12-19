import { useSyncExternalStore } from "react";

let reachable = true;
const listeners = new Set<() => void>();

/**
 * Records whether the last request to the API got an answer. A browser that is online can still fail to reach
 * Bloom (server down, restarting, wrong URL), which `navigator.onLine` never reports.
 */
export function setServerReachable(value: boolean): void {
    if (reachable === value) return;
    reachable = value;
    listeners.forEach(listener => listener());
}

export function isServerReachable(): boolean {
    return reachable;
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

/** False while the browser is online but the API refuses or drops connections; true again at the next answer. */
export function useServerReachable(): boolean {
    return useSyncExternalStore(subscribe, isServerReachable, () => true);
}
