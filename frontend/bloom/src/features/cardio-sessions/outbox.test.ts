import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "./api.ts";

const save = vi.fn();
vi.mock("./api.ts", () => ({ saveSession: (s: Session) => save(s) }));
vi.mock("../../assets/js/data/apiClient.ts", () => ({ isUnreachable: (e: unknown) => (e as { unreachable?: boolean }).unreachable === true }));

import { flushOutbox, pending, saveOrQueue } from "./outbox.ts";

const session = (id: string): Session => ({ id, name: id, sport: "Run", date: null, blocks: [{ repeats: 1, steps: [{ kind: "Work", endsBy: "Time", amount: 60, target: "None", targetValue: null }] }] });

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });

beforeEach(() => { store.clear(); save.mockReset(); });

describe("outbox", () => {
    it("keeps a session saved with no connection and sends it later once", async () => {
        save.mockRejectedValueOnce({ unreachable: true });
        expect(await saveOrQueue(session("a"))).toMatchObject({ queued: true });
        expect(pending()).toHaveLength(1);
        save.mockImplementation(async (s: Session) => s);
        expect(await flushOutbox()).toHaveLength(1);
        expect(pending()).toHaveLength(0);
        expect(await flushOutbox()).toHaveLength(0);
    });
    it("queueing the same session twice keeps one copy", async () => {
        save.mockRejectedValue({ unreachable: true });
        await saveOrQueue(session("a"));
        await saveOrQueue(session("a"));
        expect(pending()).toHaveLength(1);
    });
    it("does not queue a refusal from the server", async () => {
        save.mockRejectedValueOnce({ unreachable: false });
        await expect(saveOrQueue(session("a"))).rejects.toBeDefined();
        expect(pending()).toHaveLength(0);
    });
    it("keeps what it couldn't send", async () => {
        save.mockRejectedValue({ unreachable: true });
        await saveOrQueue(session("a"));
        expect(await flushOutbox()).toHaveLength(0);
        expect(pending()).toHaveLength(1);
    });
});
