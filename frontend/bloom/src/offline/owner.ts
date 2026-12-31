import { readLast } from "../utils/lastSeen.ts";

/**
 * Whose account this device is signed in to. What is kept on the device until it is saved (the outbox, drafts) carries
 * it, so it is never sent or shown as someone else who signs in here later (#365).
 *
 * Shared by every tab through localStorage. "" is nobody (signed out, or signing in); no value at all means nobody
 * signed in or out since owners exist, so what has no owner yet is still this person's.
 */
const OWNER_KEY = "bloom.account";
/** Whose the things are that were saved before owners existed. */
const LEGACY_KEY = "bloom.accountBefore";

type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createOwner(storage: KeyValue | null, lastUserId: () => string | undefined) {
    // Blocked storage: it lives in memory for this visit, like the rest of what's kept on the device.
    const memory = new Map<string, string>();
    const read = (key: string) => { try { return storage ? storage.getItem(key) : memory.get(key) ?? null; } catch { return memory.get(key) ?? null; } };
    const write = (key: string, value: string) => { memory.set(key, value); try { storage?.setItem(key, value); } catch { /* memory has it */ } };

    function set(id: string): void {
        if (read(OWNER_KEY) === null) write(LEGACY_KEY, id);
        write(OWNER_KEY, id);
    }

    const before = read(OWNER_KEY) === null ? lastUserId() : undefined;
    if (before) set(before);

    const current = () => read(OWNER_KEY) || null;
    const owns = (owner: string | undefined) => {
        const me = current();
        return me !== null && (owner ?? read(LEGACY_KEY)) === me;
    };

    return {
        /** The account id, or null when nobody is known to be signed in. */
        current,
        /** The server said who is signed in. */
        set,
        /** Signed out, or about to sign in: nothing on the device is sent until {@link set} says who it is. */
        clear: () => write(OWNER_KEY, ""),
        /** Whether something saved with this owner belongs to who is signed in now. */
        owns,
        /** The storage key of something each account has its own of; takes over what was saved before owners existed. */
        key(base: string): string {
            const me = current();
            if (me === null) return base;
            const mine = `${base}.${me}`;
            try {
                const old = owns(undefined) ? storage?.getItem(base) : null;
                if (old != null) {
                    storage!.setItem(mine, old);
                    storage!.removeItem(base);
                }
            } catch { /* storage full or blocked */ }
            return mine;
        },
    };
}

const deviceStorage = () => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

export const deviceOwner = createOwner(deviceStorage(), () => readLast<{ id?: string }>("user")?.id);
