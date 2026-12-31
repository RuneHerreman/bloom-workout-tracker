import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createOutbox, type OutboxEntry } from "../features/logbook/outboxCore.ts";
import { createMemoryStore } from "./offlineStore.ts";
import { createOwner } from "./owner.ts";

/** One device: its storage outlives a reload, which makes a new owner on the same storage. */
function device(values: Record<string, string> = {}) {
    const map = new Map(Object.entries(values));
    const storage = {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => { map.set(k, v); },
        removeItem: (k: string) => { map.delete(k); },
    };
    return { map, open: (lastUser?: string) => createOwner(storage, () => lastUser) };
}

const request = (clientId: string) => ({
    path: "logs", url: "http://api/logs", clientId, body: { name: "Push day", clientId, exercises: [] },
});

function outboxFor(owner: ReturnType<typeof createOwner>, store = createMemoryStore()) {
    const state = { online: false, sent: [] as string[], store };
    const outbox = createOutbox({
        store, owner, isTransient: () => true,
        send: async (e: OutboxEntry) => { if (!state.online) throw new Error("offline"); state.sent.push(e.clientId); return e.clientId; },
    });
    return { state, outbox };
}

describe("what waits on the device belongs to who saved it (#365)", () => {
    it("never sends or shows A's entries as B, and sends them when A is back", async () => {
        const owner = device().open();
        const { state, outbox } = outboxFor(owner);
        owner.set("a");
        await outbox.submit(request("from-a"));
        expect(outbox.snapshot()).toHaveLength(1);

        owner.clear();
        state.online = true;
        await outbox.flush();
        owner.set("b");
        await outbox.flush();
        expect(state.sent).toEqual([]);
        expect(outbox.snapshot()).toEqual([]);

        await outbox.submit(request("from-b"));
        expect(state.sent).toEqual(["from-b"]);

        owner.set("a");
        await outbox.flush();
        expect(state.sent).toEqual(["from-b", "from-a"]);
    });

    it("stops halfway when someone else signs in while it is sending", async () => {
        const owner = device().open();
        const store = createMemoryStore();
        owner.set("a");
        const waiting = outboxFor(owner, store);
        await waiting.outbox.submit(request("first"));
        await waiting.outbox.submit(request("second"));

        const sent: string[] = [];
        const outbox = createOutbox({ store, owner, isTransient: () => true, send: async (e: OutboxEntry) => { sent.push(e.clientId); owner.set("b"); return e.clientId; } });
        await outbox.flush();

        expect(sent).toHaveLength(1);
    });

    it("gives the screen the same list until something changes", async () => {
        const owner = device().open();
        owner.set("a");
        const { outbox } = outboxFor(owner);
        await outbox.submit(request("c1"));
        expect(outbox.snapshot()).toBe(outbox.snapshot());
    });

    it("gives what was saved before owners existed to who was last signed in, not to who signs in next", async () => {
        const store = createMemoryStore();
        await store.put("outbox", "old", { ...request("old"), createdAt: 1, status: "pending", attempts: 0 });
        const phone = device();
        const owner = phone.open("a");
        const { state, outbox } = outboxFor(owner, store);
        state.online = true;

        owner.clear();
        owner.set("b");
        await outbox.flush();
        expect(state.sent).toEqual([]);

        owner.clear();
        phone.open().set("a");
        await outbox.flush();
        expect(state.sent).toEqual(["old"]);
    });

    it("keeps old entries unsent when nobody knows whose they are", () => {
        const owner = device().open();
        owner.clear();
        owner.set("b");
        expect(owner.owns(undefined)).toBe(false);
    });

    it("keeps a draft per account, and takes over the one from before", () => {
        const phone = device({ "bloom.logDraft": "A's draft" });
        const owner = phone.open("a");
        expect(phone.map.get(owner.key("bloom.logDraft"))).toBe("A's draft");

        owner.clear();
        owner.set("b");
        expect(phone.map.get(owner.key("bloom.logDraft"))).toBeUndefined();

        owner.set("a");
        expect(phone.map.get(owner.key("bloom.logDraft"))).toBe("A's draft");
    });
});

describe("the service worker's replay (public/sw-sync.js)", () => {
    const entry = (clientId: string, owner?: string) => ({ ...request(clientId), createdAt: 1, status: "pending", attempts: 0, owner });

    /** Runs the worker script with a browser made of the few parts it uses. */
    async function replay(entries: ReturnType<typeof entry>[], signedInAs: string | null) {
        const rows = new Map(entries.map(e => [e.clientId, e]));
        const done = <T,>(result: T) => { const r = { result, onsuccess: () => {} }; queueMicrotask(() => r.onsuccess()); return r; };
        const db = { transaction: () => ({ objectStore: () => ({
            getAll: () => done([...rows.values()]),
            delete: (key: string) => { rows.delete(key); return done(undefined); },
        }) }) };
        const posted: string[] = [];
        const fetch = async (url: string, init: { method?: string; body?: string }) => {
            if (init.method === "POST") { posted.push((JSON.parse(init.body!) as { clientId: string }).clientId); return { ok: true, status: 201 }; }
            expect(url).toBe("http://api/users/me");
            return { ok: signedInAs !== null, status: signedInAs ? 200 : 401, json: async () => ({ id: signedInAs }) };
        };
        const listeners: Record<string, (e: unknown) => void> = {};
        const self = { clients: { matchAll: async () => [] }, addEventListener: (name: string, l: (e: unknown) => void) => { listeners[name] = l; } };
        const script = readFileSync(new URL("../../public/sw-sync.js", import.meta.url), "utf8");
        new Function("self", "indexedDB", "fetch", script)(self, { open: () => done(db) }, fetch);
        let run: Promise<void> = Promise.resolve();
        listeners.sync({ tag: "bloom-outbox", waitUntil: (p: Promise<void>) => { run = p; } });
        const failed = await run.then(() => false, () => true);
        return { posted, left: [...rows.keys()], failed };
    }

    it("sends only the entries of who is signed in", async () => {
        const { posted, left, failed } = await replay([entry("a1", "a"), entry("b1", "b"), entry("unknown")], "b");
        expect(posted).toEqual(["b1"]);
        expect(left).toEqual(["a1", "unknown"]);
        expect(failed).toBe(false);
    });

    it("sends nothing and tries again later when nobody is signed in", async () => {
        const { posted, failed } = await replay([entry("a1", "a")], null);
        expect(posted).toEqual([]);
        expect(failed).toBe(true);
    });
});
