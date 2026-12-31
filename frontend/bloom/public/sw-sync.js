/*
 * Background Sync for sessions (#74) and food entries (#107) logged offline. Loaded into the service worker with importScripts (vite.config.ts).
 *
 * The page registers the "bloom-outbox" sync when it saves a session it couldn't send. When the browser says there is
 * a connection again, this runs, even if Bloom isn't open: it POSTs what the page left in IndexedDB (each entry
 * carries its own url, so workouts and food entries replay the same way).
 * Only Chromium browsers have Background Sync; everywhere else the app replays the outbox itself (online event,
 * next visit), see src/features/logbook/outbox.ts. Both paths are safe to run together: every entry carries the
 * client id the server uses to recognise a retry.
 *
 * Entries belong to an account (offline/owner.ts): only those of whoever is signed in now are sent. One without an
 * owner (saved before owners existed) is left to the app, which knows whose it is.
 *
 * Plain JavaScript on purpose (a classic worker script, not bundled). DB and store names match offlineStore.ts.
 */
const BLOOM_DB = "bloom-offline";
const BLOOM_OUTBOX = "outbox";
const BLOOM_SYNC_TAG = "bloom-outbox";

function bloomReq(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function bloomOpenDb() {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open(BLOOM_DB, 1);
        open.onupgradeneeded = () => { ["outbox", "cache"].forEach(name => open.result.createObjectStore(name)); };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
    });
}

async function bloomReplayOutbox() {
    // An open window replays through the app itself (it also updates what's on screen).
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (windows.some(w => w.visibilityState === "visible")) {
        windows.forEach(w => w.postMessage({ type: "bloom-flush" }));
        return;
    }

    const db = await bloomOpenDb();
    const store = mode => db.transaction(BLOOM_OUTBOX, mode).objectStore(BLOOM_OUTBOX);
    const entries = (await bloomReq(store("readonly").getAll())).filter(e => e.status === "pending")
        .sort((a, b) => a.createdAt - b.createdAt);

    if (entries.length === 0) return;

    // Not signed in, or no answer: the browser schedules another try.
    const base = entries[0].url.slice(0, -entries[0].path.length);
    const me = await fetch(base + "users/me", { credentials: "include" });
    if (!me.ok) throw new Error("Bloom does not say who is signed in: " + me.status);
    const account = (await me.json()).id;

    for (const entry of entries.filter(e => e.owner === account)) {
        // A thrown fetch (still offline) rejects the whole sync, so the browser schedules another try.
        const response = await fetch(entry.url, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(entry.body),
        });
        if (response.ok) {
            await bloomReq(store("readwrite").delete(entry.clientId));
        } else if (response.status >= 400 && response.status < 500 && ![401, 408, 429].includes(response.status)) {
            // Refused for good: keep it for the app to show, but don't try again.
            await bloomReq(store("readwrite").put({ ...entry, status: "failed", error: "The server refused this session.", attempts: entry.attempts + 1 }, entry.clientId));
        } else {
            throw new Error("Bloom is not accepting sessions yet: " + response.status);
        }
    }
}

self.addEventListener("sync", event => {
    if (event.tag === BLOOM_SYNC_TAG) event.waitUntil(bloomReplayOutbox());
});
