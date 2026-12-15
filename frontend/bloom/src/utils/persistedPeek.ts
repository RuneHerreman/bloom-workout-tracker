import { lastUser } from "../features/auth/api.ts";
import { createSwrCache } from "./swrCache.ts";

/**
 * Keeps the last answer of a module-level list (foods, exercises, logs, templates) in the SWR cache, so a dialog or page
 * that opens in a new visit has it on the first frame, while the fresh answer loads behind it. Any write drops it
 * (`invalidateSwr`), like every other SWR cache.
 */
export function persistedPeek<T>(name: string, prepare: (value: T) => T = v => v) {
    const cache = createSwrCache<T>(name);
    return {
        /** Pass the fetch through: its answer is stored for this user. */
        track(promise: Promise<T>): Promise<T> {
            const token = cache.begin();
            promise.then(value => { const id = lastUser()?.id; if (id) cache.write(id, prepare(value), token); }, () => {});
            return promise;
        },
        /** The stored answer, or undefined. */
        read(): T | undefined {
            const id = lastUser()?.id;
            return id ? cache.read(id) : undefined;
        },
    };
}
