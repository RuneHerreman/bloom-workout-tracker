import { beforeEach, describe, expect, it, vi } from "vitest";

const { imported, deleted, failProgram } = vi.hoisted(() => ({ imported: [] as string[], deleted: [] as string[], failProgram: { on: false } }));
vi.mock("../templates/share.ts", () => ({
    buildShareFile: vi.fn(),
    MAX_SHARE_BYTES: 1_000_000,
    importSharedTemplate: vi.fn(async () => {
        const id = `t${imported.length + 1}`;
        imported.push(id);
        return { workoutTemplateId: id };
    }),
}));
vi.mock("../templates/api.ts", () => ({ deleteTemplate: vi.fn(async (id: string) => { deleted.push(id); }) }));
vi.mock("./api.ts", () => ({
    saveProgram: vi.fn(async () => {
        if (failProgram.on) throw { status: 400, error: "Bad program" };
        return { id: "p1" };
    }),
}));

import { importProgram } from "./share.ts";

const body = {
    name: "Block", weeks: [{ rir: 2, repsDelta: 0, setDelta: 0, deload: false }],
    days: [{ weekday: 1, template: 0 }, { weekday: 3, template: 1 }],
    templates: [{}, {}],
} as unknown as Parameters<typeof importProgram>[0];

describe("importProgram", () => {
    beforeEach(() => { imported.length = 0; deleted.length = 0; failProgram.on = false; });

    it("keeps the templates when the program is saved", async () => {
        await importProgram(body);
        expect(imported).toEqual(["t1", "t2"]);
        expect(deleted).toEqual([]);
    });

    it("deletes the templates it added when the program can't be saved", async () => {
        failProgram.on = true;
        await expect(importProgram(body)).rejects.toMatchObject({ error: "Bad program" });
        expect(deleted.sort()).toEqual(["t1", "t2"]);
    });
});
