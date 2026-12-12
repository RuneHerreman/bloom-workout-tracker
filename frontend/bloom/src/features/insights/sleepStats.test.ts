import { describe, expect, it } from "vitest";
import type { SleepSessionData } from "../health/api.ts";
import { clock, clockStats, hasStages, minutesOfDay, stageShares, toNights } from "./sleepStats.ts";

const session = (o: Partial<SleepSessionData>): SleepSessionData => ({
    date: "2026-12-10", source: "Ingest", startUtc: "", endUtc: "", utcOffsetMinutes: 60, asleepMin: 420,
    awakeMin: null, lightMin: null, deepMin: null, remMin: null, efficiencyPct: null, score: null,
    bedtime: "23:00:00", wakeTime: "07:00:00", ...o,
});

describe("clockStats", () => {
    it("averages bedtimes that cross midnight around midnight, not noon", () => {
        const r = clockStats([minutesOfDay("23:30:00"), minutesOfDay("00:30:00")])!;
        expect(clock(r.mean)).toBe("00:00");
        expect(r.spread).toBe(30);
    });
    it("is exact for identical times and has no spread", () => {
        expect(clockStats([420, 420, 420])).toEqual({ mean: 420, spread: 0 });
    });
    it("handles evening-only times", () => {
        const r = clockStats([22 * 60, 23 * 60])!;
        expect(clock(r.mean)).toBe("22:30");
        expect(r.spread).toBe(30);
    });
    it("is null without nights", () => expect(clockStats([])).toBeNull());
});

describe("toNights", () => {
    it("adds a nap to the night and keeps the bed and wake time of the longest session", () => {
        const [n] = toNights([session({ asleepMin: 400, deepMin: 80 }), session({ asleepMin: 30, bedtime: "14:00:00", wakeTime: "14:30:00" })]);
        expect(n.asleepMin).toBe(430);
        expect(n.deepMin).toBe(80);
        expect([n.bedMin, n.wakeMin]).toEqual([1380, 420]);
    });
    it("marks nights without stages", () => {
        expect(hasStages(toNights([session({})])[0])).toBe(false);
    });
});

describe("stageShares", () => {
    it("averages over nights with stages only and shares sum to 100", () => {
        const nights = toNights([
            session({ date: "2026-12-09", deepMin: 60, remMin: 90, lightMin: 240, awakeMin: 30 }),
            session({ date: "2026-12-10", deepMin: 100, remMin: 90, lightMin: 200, awakeMin: 30 }),
            session({ date: "2026-12-08" }),
        ]);
        const s = stageShares(nights);
        expect(s.find(x => x.key === "deep")!.avgMin).toBe(80);
        expect(s.reduce((t, x) => t + x.sharePct, 0)).toBeCloseTo(100, 0);
    });
    it("is empty when no night has stages", () => expect(stageShares(toNights([session({})]))).toEqual([]));
});
