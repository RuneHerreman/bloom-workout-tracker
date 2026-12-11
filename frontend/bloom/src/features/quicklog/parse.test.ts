import { describe, expect, it } from "vitest";
import { parseQuickLog, parseQty, secondsToDuration, type ParsedSet } from "./parse.ts";

type Expected = Partial<ParsedSet>;
const set = (over: Expected): ParsedSet => ({
    reps: null, weight: null, weightUnit: null, distance: null, distanceUnit: null, durationSeconds: null, rir: null, ...over,
});

// [input, name, sets]
const OK: [string, string, Expected[]][] = [
    // sets x reps, trailing weight
    ["bench 3x8 80", "bench", [{ reps: 8, weight: 80 }, { reps: 8, weight: 80 }, { reps: 8, weight: 80 }]],
    ["bench press 3x8 80", "bench press", [{ reps: 8, weight: 80 }, { reps: 8, weight: 80 }, { reps: 8, weight: 80 }]],
    ["bench 3x8 80kg", "bench", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
    ["bench 3x8 80 kg", "bench", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
    ["bench 3x8 175lb", "bench", Array(3).fill({ reps: 8, weight: 175, weightUnit: "lbs" })],
    ["bench 3x8 175 lbs", "bench", Array(3).fill({ reps: 8, weight: 175, weightUnit: "lbs" })],
    ["bench 3 x 8 80", "bench", Array(3).fill({ reps: 8, weight: 80 })],
    ["bench 3×8 @80", "bench", Array(3).fill({ reps: 8, weight: 80 })],
    ["bench 3x8 @ 82.5", "bench", Array(3).fill({ reps: 8, weight: 82.5 })],
    ["bench 80 3x8", "bench", Array(3).fill({ reps: 8, weight: 80 })],
    ["Bench Press 5X5 100", "Bench Press", Array(5).fill({ reps: 5, weight: 100 })],
    ["incline db press 4x10 22.5kg", "incline db press", Array(4).fill({ reps: 10, weight: 22.5, weightUnit: "kg" })],
    ["pull up 3x8 +10", "pull up", Array(3).fill({ reps: 8, weight: 10 })],
    ["pull up 3x8 -20kg", "pull up", Array(3).fill({ reps: 8, weight: -20, weightUnit: "kg" })],
    ["pull up 3x10", "pull up", Array(3).fill({ reps: 10 })],
    ["pushups 2x15", "pushups", Array(2).fill({ reps: 15 })],
    ["curl 3x12 15 rir2", "curl", Array(3).fill({ reps: 12, weight: 15, rir: 2 })],
    // weight x reps
    ["squat 100x5", "squat", [{ reps: 5, weight: 100 }]],
    ["squat 100x5, 105x5, 110x3", "squat", [{ reps: 5, weight: 100 }, { reps: 5, weight: 105 }, { reps: 3, weight: 110 }]],
    ["squat 100x5,105x5,110x3", "squat", [{ reps: 5, weight: 100 }, { reps: 5, weight: 105 }, { reps: 3, weight: 110 }]],
    ["squat 100kgx5", "squat", [{ reps: 5, weight: 100, weightUnit: "kg" }]],
    ["squat 225lbx5, 245lbx3", "squat", [{ reps: 5, weight: 225, weightUnit: "lbs" }, { reps: 3, weight: 245, weightUnit: "lbs" }]],
    ["ohp 40x8 rir1", "ohp", [{ reps: 8, weight: 40, rir: 1 }]],
    ["squat 5x5, 5x3", "squat", [{ reps: 5, weight: 5 }, { reps: 3, weight: 5 }]],
    // slash lists
    ["deadlift 5/5/3 @140 rir2", "deadlift", [{ reps: 5, weight: 140, rir: 2 }, { reps: 5, weight: 140, rir: 2 }, { reps: 3, weight: 140, rir: 2 }]],
    ["deadlift 5/3/1 140kg", "deadlift", [5, 3, 1].map(reps => ({ reps, weight: 140, weightUnit: "kg" }))],
    ["row 10/10/8", "row", [{ reps: 10 }, { reps: 10 }, { reps: 8 }]],
    // RIR / RPE
    ["bench 3x5 100 rir 2", "bench", Array(3).fill({ reps: 5, weight: 100, rir: 2 })],
    ["bench 3x5 100 rpe8", "bench", Array(3).fill({ reps: 5, weight: 100, rir: 2 })],
    ["bench 3x5 100 RPE 9.5", "bench", Array(3).fill({ reps: 5, weight: 100, rir: 0.5 })],
    // cardio
    ["run 5k 25:30", "run", [{ distance: 5, distanceUnit: "km", durationSeconds: 25 * 60 + 30 }]],
    ["run 5km 25:30", "run", [{ distance: 5, distanceUnit: "km", durationSeconds: 1530 }]],
    ["run 5 km 25:30", "run", [{ distance: 5, distanceUnit: "km", durationSeconds: 1530 }]],
    ["run 10.5k 1:02:10", "run", [{ distance: 10.5, distanceUnit: "km", durationSeconds: 3730 }]],
    ["run 3mi 24:00", "run", [{ distance: 3, distanceUnit: "miles", durationSeconds: 1440 }]],
    ["run 3 miles 24:00", "run", [{ distance: 3, distanceUnit: "miles", durationSeconds: 1440 }]],
    ["run 5k", "run", [{ distance: 5, distanceUnit: "km" }]],
    ["bike 45min", "bike", [{ durationSeconds: 2700 }]],
    ["bike 45 min", "bike", [{ durationSeconds: 2700 }]],
    ["bike 1h30m", "bike", [{ durationSeconds: 5400 }]],
    ["bike 1h", "bike", [{ durationSeconds: 3600 }]],
    ["swim 1500m 25:00", "swim", [{ distance: 1500, distanceUnit: "meters", durationSeconds: 1500 }]],
    ["row 2000m 7:45", "row", [{ distance: 2000, distanceUnit: "meters", durationSeconds: 465 }]],
    ["run 4x400m", "run", Array(4).fill({ distance: 400, distanceUnit: "meters" })],
    ["run 3x1km 4:30", "run", Array(3).fill({ distance: 1, distanceUnit: "km", durationSeconds: 270 })],
    // durations
    ["plank 3x60s", "plank", Array(3).fill({ durationSeconds: 60 })],
    ["plank 60s", "plank", [{ durationSeconds: 60 }]],
    ["plank 2x1m30s", "plank", Array(2).fill({ durationSeconds: 90 })],
    ["plank 3x45sec", "plank", Array(3).fill({ durationSeconds: 45 })],
    ["wall sit 2x1:00", "wall sit", Array(2).fill({ durationSeconds: 60 })],
    ["farmer walk 3x40s 32kg", "farmer walk", Array(3).fill({ durationSeconds: 40, weight: 32, weightUnit: "kg" })],
    // misc
    ["bench 80", "bench", [{ weight: 80 }]],
    ["dips bw 3x10", "dips bw", Array(3).fill({ reps: 10 })],
    ["bench", "bench", []],
    ["  bench   3x8   80  ", "bench", Array(3).fill({ reps: 8, weight: 80 })],
];

describe("parseQuickLog: understood lines", () => {
    it.each(OK)("%s", (input, name, sets) => {
        const parsed = parseQuickLog(input);
        expect(parsed.unrecognized).toEqual([]);
        expect(parsed.ok).toBe(true);
        expect(parsed.name).toBe(name);
        expect(parsed.sets).toEqual(sets.map(set));
    });

    it("has at least 30 examples", () => expect(OK.length).toBeGreaterThanOrEqual(30));
});

// [input, text flagged]
const BAD: [string, string[]][] = [
    ["bench 3x8 80 banana", ["banana"]],
    ["bench 3x8 80 80", ["80"]],
    ["bench 3xx8 80", ["3xx8"]],
    ["bench 3x8 rir2 rir3", ["rir3"]],
    ["bench 0x8 80", ["0x8"]],
    ["bench 3x0 80", ["3x0"]],
    ["bench 3x8 80 @90", ["@90"]],
    ["run 5k 25:30 6k", ["6k"]],
    ["run 5k 25:99", ["25:99"]],
    ["squat 100x5, 105 x five", ["x", "five"]],
    ["bench 3x8 80 then curls", ["then", "curls"]],
    ["bench 5/0/3", ["5/0/3"]],
    ["bench 3x8 80 rpe11", ["rpe11"]],
];

describe("parseQuickLog: what it does not understand", () => {
    it.each(BAD)("%s", (input, flagged) => {
        const parsed = parseQuickLog(input);
        expect(parsed.ok).toBe(false);
        expect(parsed.unrecognized.map(u => u.text)).toEqual(flagged);
    });

    it("points at the exact place in the text", () => {
        const input = "bench 3x8 80 banana";
        const [span] = parseQuickLog(input).unrecognized;
        expect(input.slice(span.start, span.end)).toBe("banana");
        expect(span.start).toBe(13);
    });

    it("keeps the spans of glued tokens ('80 kg') whole", () => {
        const input = "bench 3x8 80 kg 90 kg";
        const parsed = parseQuickLog(input);
        expect(parsed.unrecognized).toHaveLength(1);
        expect(parsed.unrecognized[0].text).toBe("90 kg");
        expect(input.slice(parsed.unrecognized[0].start, parsed.unrecognized[0].end)).toBe("90 kg");
    });

    it("is not ok without an exercise name", () => {
        const parsed = parseQuickLog("3x8 80");
        expect(parsed.name).toBe("");
        expect(parsed.ok).toBe(false);
        expect(parsed.sets).toHaveLength(3);
    });

    it("treats an empty line as nothing", () => {
        expect(parseQuickLog("   ")).toEqual({ name: "", sets: [], unrecognized: [], ok: false });
    });

    it("caps absurd set counts", () => {
        expect(parseQuickLog("bench 999x8 80").unrecognized.map(u => u.text)).toEqual(["999x8"]);
    });
});

describe("parseQty", () => {
    it.each([
        ["80", { kind: "num", value: 80 }],
        ["80kg", { kind: "weight", value: 80, unit: "kg" }],
        ["12.5LBS", { kind: "weight", value: 12.5, unit: "lbs" }],
        ["5k", { kind: "distance", value: 5, unit: "km" }],
        ["400m", { kind: "distance", value: 400, unit: "meters" }],
        ["1:30", { kind: "duration", value: 90 }],
        ["1m30s", { kind: "duration", value: 90 }],
        ["2h", { kind: "duration", value: 7200 }],
    ])("%s", (text, qty) => expect(parseQty(text)).toEqual(qty));

    it.each(["", "kg", "abc", "5x", "1:7"])("rejects %j", text => expect(parseQty(text)).toBeNull());
});

describe("secondsToDuration", () => {
    it("uses the API's hh:mm:ss", () => {
        expect(secondsToDuration(1530)).toBe("00:25:30");
        expect(secondsToDuration(3730)).toBe("01:02:10");
        expect(secondsToDuration(60)).toBe("00:01:00");
    });
});
