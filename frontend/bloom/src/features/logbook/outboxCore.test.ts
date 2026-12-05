import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../../offline/offlineStore.ts";
import { createOutbox, type OutboxEntry } from "./outboxCore.ts";

const unreachable = { failure: true, unreachable: true, error: "offline" };
const refused = { failure: true, status: 400, error: "Name is required" };
const isTransient = (e: unknown) => (e as { unreachable?: boolean }).unreachable === true;

function request(clientId: string, name = "Push day") {
    return {
        path: "logs", url: "http://api/logs", clientId,
        body: {
            name, clientId,
            exercises: [{
                exerciseId: "e1", order: 1, gpxData: null, note: null, gear: [], group: { letter: "A", position: 1 },
                sets: [{ type: "Strength" as const, order: 1, reps: 5, weight: 100, weightUnit: "Kg" as const, rir: null, duration: null, distance: null, distanceUnit: null }],
            }],
        },
    };
}

/** A fake server that, like the real one, answers a repeated client id with the workout it already has. */
function fakeServer(options: { online?: boolean } = {}) {
    const state = { online: options.online ?? true, created: new Map<string, string>(), requests: 0 };
    const send = async (entry: OutboxEntry) => {
        state.requests++;
        if (!state.online) throw unreachable;
        if (!state.created.has(entry.clientId)) state.created.set(entry.clientId, `server-${state.created.size + 1}`);
        return state.created.get(entry.clientId)!;
    };
    return { state, send };
}

describe("outbox", () => {
    it("sends straight away when online and keeps nothing behind", async () => {
        const server = fakeServer();
        const outbox = createOutbox({ store: createMemoryStore(), send: server.send, isTransient });

        const result = await outbox.submit(request("c1"));

        expect(result).toEqual({ status: "synced", id: "server-1" });
        expect(outbox.snapshot()).toEqual([]);
    });

    it("queues when the server can't be reached, then syncs once when it comes back", async () => {
        const server = fakeServer({ online: false });
        const store = createMemoryStore();
        const outbox = createOutbox({ store, send: server.send, isTransient });
        const synced: string[] = [];
        outbox.onSynced((entry, id) => synced.push(`${entry.clientId}->${id}`));

        const result = await outbox.submit(request("c1"));
        expect(result.status).toBe("queued");
        expect(outbox.snapshot()).toHaveLength(1);
        expect((await store.all("outbox"))).toHaveLength(1);

        server.state.online = true;
        await outbox.flush();
        await outbox.flush();

        expect(synced).toEqual(["c1->server-1"]);
        expect(outbox.snapshot()).toEqual([]);
        expect(await store.all("outbox")).toEqual([]);
        expect(server.state.created.size).toBe(1);
    });

    it("doesn't even try while the browser says it is offline", async () => {
        const server = fakeServer();
        const outbox = createOutbox({ store: createMemoryStore(), send: server.send, isTransient, canTry: () => false });

        const result = await outbox.submit(request("c1"));

        expect(result.status).toBe("queued");
        expect(server.state.requests).toBe(0);
    });

    it("survives a restart: a new outbox over the same store replays what was left", async () => {
        const store = createMemoryStore();
        const offline = fakeServer({ online: false });
        await createOutbox({ store, send: offline.send, isTransient }).submit(request("c1"));

        const online = fakeServer();
        const restarted = createOutbox({ store, send: online.send, isTransient });
        await restarted.load();
        expect(restarted.snapshot().map(e => e.clientId)).toEqual(["c1"]);
        await restarted.flush();

        expect(restarted.snapshot()).toEqual([]);
        expect(online.state.created.size).toBe(1);
    });

    it("a retry the server already has (the response got lost) doesn't create a second workout", async () => {
        const server = fakeServer();
        const store = createMemoryStore();
        // The first attempt reached the server, but the answer never came back: the entry is still stored.
        await server.send({ ...request("c1"), createdAt: 1, status: "pending", attempts: 0 });
        await store.put("outbox", "c1", { ...request("c1"), createdAt: 1, status: "pending", attempts: 0 });

        const outbox = createOutbox({ store, send: server.send, isTransient });
        await outbox.load();
        await outbox.flush();

        expect(server.state.requests).toBe(2);
        expect(server.state.created.size).toBe(1);
        expect(outbox.snapshot()).toEqual([]);
    });

    it("replays in the order the sessions were saved and stops at the first one that can't get through", async () => {
        const sent: string[] = [];
        let online = false;
        const outbox = createOutbox({
            store: createMemoryStore(), isTransient,
            send: async e => { if (!online) throw unreachable; sent.push(e.clientId); return `s-${e.clientId}`; },
        });
        await outbox.submit(request("first"));
        await outbox.submit(request("second"));

        online = true;
        await outbox.flush();

        expect(sent).toEqual(["first", "second"]);
    });

    it("keeps the exercise group through the outbox", async () => {
        const store = createMemoryStore();
        let sentBody: OutboxEntry["body"] | undefined;
        const outbox = createOutbox({ store, isTransient, send: async e => { sentBody = e.body; return "s1"; } });
        const offline = createOutbox({ store, isTransient, send: async () => { throw unreachable; } });
        await offline.submit(request("c1"));
        expect((await store.all<OutboxEntry>("outbox"))[0].body.exercises[0].group).toEqual({ letter: "A", position: 1 });

        await outbox.load();
        await outbox.flush();

        expect(sentBody?.exercises[0].group).toEqual({ letter: "A", position: 1 });
    });

    it("a session the server refuses is rejected to the editor and not kept", async () => {
        const outbox = createOutbox({
            store: createMemoryStore(), isTransient,
            send: async () => { throw refused; },
        });

        await expect(outbox.submit(request("c1"))).rejects.toMatchObject({ error: "Name is required" });
        expect(outbox.snapshot()).toEqual([]);
    });

    it("a queued session the server later refuses is marked failed, kept, and not retried", async () => {
        let mode: "offline" | "refuse" = "offline";
        let calls = 0;
        const outbox = createOutbox({
            store: createMemoryStore(), isTransient,
            send: async () => { calls++; throw mode === "offline" ? unreachable : refused; },
        });
        await outbox.submit(request("c1"));
        mode = "refuse";
        await outbox.flush();
        const callsAfterRefusal = calls;
        await outbox.flush();

        expect(outbox.snapshot()[0]).toMatchObject({ status: "failed", error: "Name is required" });
        expect(calls).toBe(callsAfterRefusal);
    });

    it("discard removes a queued session from the device", async () => {
        const store = createMemoryStore();
        const outbox = createOutbox({ store, isTransient, send: fakeServer({ online: false }).send });
        await outbox.submit(request("c1"));

        await outbox.discard("c1");

        expect(outbox.snapshot()).toEqual([]);
        expect(await store.all("outbox")).toEqual([]);
    });

    it("two outboxes on one store only see and send their own kind", async () => {
        const store = createMemoryStore();
        const logs = fakeServer({ online: false });
        const food = fakeServer({ online: false });
        const logOutbox = createOutbox({ store, isTransient, send: logs.send });
        const foodOutbox = createOutbox({ store, isTransient, send: food.send, kind: "food" });
        await logOutbox.submit(request("log-1"));
        await foodOutbox.submit(request("food-1"));

        // A restart: fresh outboxes over the same store, now online.
        logs.state.online = food.state.online = true;
        const restartedLogs = createOutbox({ store, isTransient, send: logs.send });
        const restartedFood = createOutbox({ store, isTransient, send: food.send, kind: "food" });
        await restartedLogs.load();
        await restartedFood.load();
        expect(restartedLogs.snapshot().map(e => e.clientId)).toEqual(["log-1"]);
        expect(restartedFood.snapshot().map(e => e.clientId)).toEqual(["food-1"]);

        await restartedLogs.flush();
        expect([...logs.state.created.keys()]).toEqual(["log-1"]);
        expect(food.state.created.size).toBe(0);
        expect((await store.all<OutboxEntry>("outbox")).map(e => e.clientId)).toEqual(["food-1"]);

        await restartedFood.flush();
        expect([...food.state.created.keys()]).toEqual(["food-1"]);
        expect(await store.all("outbox")).toEqual([]);
    });

    it("tells subscribers when entries change, with a new snapshot each time", async () => {
        const outbox = createOutbox({ store: createMemoryStore(), isTransient, send: fakeServer({ online: false }).send });
        const snapshots: unknown[] = [];
        outbox.subscribe(() => snapshots.push(outbox.snapshot()));

        await outbox.submit(request("c1"));

        expect(snapshots.length).toBeGreaterThan(0);
        expect(new Set(snapshots).size).toBe(snapshots.length);
    });
});
