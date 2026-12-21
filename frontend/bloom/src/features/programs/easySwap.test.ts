import { describe, expect, it } from "vitest";
import type { Session } from "../cardio-sessions/api.ts";
import { easySwap, isHard } from "./easySwap.ts";

const step = (kind: "WarmUp" | "Work" | "CoolDown", amount: number) => ({ kind, endsBy: "Time" as const, amount, target: "None" as const, targetValue: null });
const intervals: Session = { id: "s", name: "Intervals", sport: "Run", date: null, blocks: [{ repeats: 1, steps: [step("WarmUp", 600)] }, { repeats: 4, steps: [step("Work", 180)] }, { repeats: 1, steps: [step("CoolDown", 300)] }] };

describe("easy swap", () => {
    it("a hard session becomes the same time in zone 2, as a new session", () => {
        const easy = easySwap(intervals, "new", "2026-12-21")!;

        expect(easy).toMatchObject({ id: "new", date: "2026-12-21", name: "Easy Intervals", sport: "Run" });
        expect(easy.blocks[0]!.steps).toEqual([{ kind: "Recovery", endsBy: "Time", amount: 1620, target: "HeartRateZone", targetValue: 2 }]);
        expect(intervals.blocks).toHaveLength(3);
    });

    it("an easy session has nothing to swap", () => {
        const easy: Session = { ...intervals, blocks: [{ repeats: 1, steps: [step("WarmUp", 1800)] }] };

        expect(isHard(easy)).toBe(false);
        expect(easySwap(easy, "n", "2026-12-21")).toBeNull();
    });
});
