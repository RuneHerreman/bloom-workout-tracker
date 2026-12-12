import { describe, expect, it } from "vitest";
import { parseQuickLog, parseQuickLogLine, parseQty, secondsToDuration, type ParsedSet } from "./parse.ts";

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

// The looser, spoken-style grammar: every form must come out as the compact one.
const x38_80 = Array(3).fill({ reps: 8, weight: 80 });
const LOOSE: [string, string, Expected[]][] = [
    // x / by / times
    ["bench 3 by 8 80", "bench", x38_80],
    ["bench 3 times 8 80", "bench", x38_80],
    ["bench 3 X 8 80", "bench", x38_80],
    ["bench 3 by 8 at 80", "bench", x38_80],
    // sets of ... at ...
    ["bench 3 sets of 8 at 80", "bench", x38_80],
    ["bench 3 sets of 8 reps at 80", "bench", x38_80],
    ["bench 3 sets of 8 with 80", "bench", x38_80],
    ["bench 3 sets of 8 at 80 kg", "bench", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
    ["bench 80 kg 3 sets of 8", "bench", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
    ["bench 1 set of 8 at 80", "bench", [{ reps: 8, weight: 80 }]],
    // number words
    ["bench three sets of eight at eighty", "bench", x38_80],
    ["bench three by eight at eighty", "bench", x38_80],
    ["bench three times eight eighty", "bench", x38_80],
    ["bench five by five at one hundred", "bench", Array(5).fill({ reps: 5, weight: 100 })],
    ["bench 5 by 5 at one hundred five", "bench", Array(5).fill({ reps: 5, weight: 105 })],
    ["squat 3 sets of 5 at one hundred twenty five", "squat", Array(3).fill({ reps: 5, weight: 125 })],
    ["squat 3 sets of 5 at ninety-two", "squat", Array(3).fill({ reps: 5, weight: 92 })],
    ["bench three sets of twelve at twenty", "bench", Array(3).fill({ reps: 12, weight: 20 })],
    ["bench 3 sets of 8 at one hundred", "bench", Array(3).fill({ reps: 8, weight: 100 })],
    // weight for reps
    ["bench 80 kilos for 8", "bench", [{ reps: 8, weight: 80, weightUnit: "kg" }]],
    ["bench 80 kilo for 8", "bench", [{ reps: 8, weight: 80, weightUnit: "kg" }]],
    ["bench 80 kg for 8 reps", "bench", [{ reps: 8, weight: 80, weightUnit: "kg" }]],
    ["bench 80 kilograms for 8 reps", "bench", [{ reps: 8, weight: 80, weightUnit: "kg" }]],
    ["bench 175 pounds for 5", "bench", [{ reps: 5, weight: 175, weightUnit: "lbs" }]],
    ["bench 175 lbs for 5 reps", "bench", [{ reps: 5, weight: 175, weightUnit: "lbs" }]],
    ["bench eighty kilos for eight", "bench", [{ reps: 8, weight: 80, weightUnit: "kg" }]],
    ["bench 8 reps at 80", "bench", [{ reps: 8, weight: 80 }]],
    ["bench 80 for 8, 85 for 6", "bench", [{ reps: 8, weight: 80 }, { reps: 6, weight: 85 }]],
    // RIR
    ["bench 3x8 80 2 in reserve", "bench", Array(3).fill({ reps: 8, weight: 80, rir: 2 })],
    ["bench 3x8 80 with 2 in reserve", "bench", Array(3).fill({ reps: 8, weight: 80, rir: 2 })],
    ["bench 3x8 80 two in reserve", "bench", Array(3).fill({ reps: 8, weight: 80, rir: 2 })],
    ["bench 3x8 80 rir two", "bench", Array(3).fill({ reps: 8, weight: 80, rir: 2 })],
    ["bench 80 kilos for 8 rir 2", "bench", [{ reps: 8, weight: 80, weightUnit: "kg", rir: 2 }]],
    // distance units
    ["run 5 kilometers 25:30", "run", [{ distance: 5, distanceUnit: "km", durationSeconds: 1530 }]],
    ["run five k 25:30", "run", [{ distance: 5, distanceUnit: "km", durationSeconds: 1530 }]],
    ["run 3 mile 24:00", "run", [{ distance: 3, distanceUnit: "miles", durationSeconds: 1440 }]],
    ["swim 500 meters", "swim", [{ distance: 500, distanceUnit: "meters" }]],
    ["bike for 45 minutes", "bike", [{ durationSeconds: 2700 }]],
    ["bike thirty minutes", "bike", [{ durationSeconds: 1800 }]],
    // names with number words stay names
    ["one arm row 3x8 20", "one arm row", Array(3).fill({ reps: 8, weight: 20 })],
    // sets x reps x weight
    ["bench 3x8x80", "bench", x38_80],
    ["bench 3x8x80kg", "bench", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
    ["bench 3×8×82.5", "bench", Array(3).fill({ reps: 8, weight: 82.5 })],
    ["bench 3 x 8 x 80", "bench", x38_80],
    ["bench 3 by 8 by 80", "bench", x38_80],
    ["bench 3x8x80 rir 2", "bench", Array(3).fill({ reps: 8, weight: 80, rir: 2 })],
    // a spoken sentence, as the recogniser returns it
    ["Bench press 3 sets of 8 at 80 kilos", "Bench press", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
];

describe("parseQuickLog: looser grammar", () => {
    it.each(LOOSE)("%s", (input, name, sets) => {
        const parsed = parseQuickLog(input);
        expect(parsed.unrecognized).toEqual([]);
        expect(parsed.ok).toBe(true);
        expect(parsed.name).toBe(name);
        expect(parsed.sets).toEqual(sets.map(set));
    });

    it("reads 'x' between a number word and a number", () => {
        expect(parseQuickLog("squat 100x5, 105 x five").sets).toEqual([{ reps: 5, weight: 100 }, { reps: 5, weight: 105 }].map(set));
    });

    it("still flags nonsense in the looser forms", () => {
        expect(parseQuickLog("bench 3 sets of 8 at 80 banana").unrecognized.map(u => u.text)).toEqual(["banana"]);
        expect(parseQuickLog("bench 3 sets of 8 at 80 at 90").ok).toBe(false);
        expect(parseQuickLog("bench 3 sets of 8 for 6").ok).toBe(false);
    });

    it("keeps spans pointing at the original text through rewrites", () => {
        const input = "bench three sets of eight at eighty banana";
        const [span] = parseQuickLog(input).unrecognized;
        expect(input.slice(span.start, span.end)).toBe("banana");
    });
});

describe("parseQuickLogLine: several exercises in one line", () => {
    const names = (input: string) => parseQuickLogLine(input).map(e => e.name);

    it.each([
        ["bench 3x8 80 and curls 3x12 14", ["bench", "curls"]],
        ["bench 3x8 80 AND curls 3x12 14", ["bench", "curls"]],
        ["bench 3x8 80; curls 3x12 14", ["bench", "curls"]],
        ["bench 3x8 80;curls 3x12 14", ["bench", "curls"]],
        ["bench 3x8 80\ncurls 3x12 14", ["bench", "curls"]],
        ["bench 3x8 80 and curls 3x12 14 and squat 5x5 100", ["bench", "curls", "squat"]],
        ["bench three sets of eight at eighty and curls three by twelve at fourteen", ["bench", "curls"]],
        ["run 5k 25:30 and bench 3x8 80", ["run", "bench"]],
    ])("%s", (input, expected) => expect(names(input)).toEqual(expected));

    it("parses each part with its own sets", () => {
        const [bench, curls] = parseQuickLogLine("bench 3x8 80 and curls 3x12 14");
        expect(bench.sets).toEqual(Array(3).fill({ reps: 8, weight: 80 }).map(set));
        expect(curls.sets).toEqual(Array(3).fill({ reps: 12, weight: 14 }).map(set));
        expect(bench.ok && curls.ok).toBe(true);
    });

    it("does not split an exercise name that contains 'and'", () => {
        expect(names("chin and dip 3x8")).toEqual(["chin and dip"]);
        expect(names("bench 3x8 80 and chin and dip 3x6")).toEqual(["bench", "chin and dip"]);
    });

    it("reports spans against the whole line", () => {
        const input = "bench 3x8 80 and curls 3x12 banana";
        const parsed = parseQuickLogLine(input);
        const span = parsed[1].unrecognized[0];
        expect(input.slice(span.start, span.end)).toBe("banana");
        expect(parsed[0].unrecognized).toEqual([]);
    });

    it("returns one entry for a single exercise and none for an empty line", () => {
        expect(parseQuickLogLine("bench 3x8 80")).toHaveLength(1);
        expect(parseQuickLogLine("  \n ")).toEqual([]);
    });

    it("keeps an empty segment from a trailing separator out of the result", () => {
        expect(names("bench 3x8 80;")).toEqual(["bench"]);
    });
});

// Found by feeding it the ways people really type: each of these used to be wrong, flagged, or silently misread.
const REAL: [string, string, Expected[]][] = [
    ["bench 8x80", "bench", [{ reps: 8, weight: 80 }]],
    ["bench 8 x 80kg", "bench", [{ reps: 8, weight: 80, weightUnit: "kg" }]],
    ["bench 135lb x 5", "bench", [{ reps: 5, weight: 135, weightUnit: "lbs" }]],
    ["bench 3x8@80", "bench", x38_80],
    ["bench, 3x8, 80", "bench", x38_80],
    ["bench: 3x8 80", "bench", x38_80],
    ["bench - 3x8 80", "bench", x38_80],
    ["bench 3x8, 80kg", "bench", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
    ["bench 3x8 80.", "bench", x38_80],
    ["bench 3x8 80 kg.", "bench", Array(3).fill({ reps: 8, weight: 80, weightUnit: "kg" })],
    ["bench 3x 8 80", "bench", x38_80],
    ["bench 3 x8 80", "bench", x38_80],
    ["did bench 3x8 80", "bench", x38_80],
    ["bench did 3x8 80", "bench", x38_80],
    ["bench for 3 sets of 8 at 80", "bench", x38_80],
    ["bench 8 at 80", "bench", [{ reps: 8, weight: 80 }]],
    ["bench 12 at 20", "bench", [{ reps: 12, weight: 20 }]],
    ["bench eighty two point five for eight", "bench", [{ reps: 8, weight: 82.5 }]],
    ["bench 80x8 85x6 90x4", "bench", [{ reps: 8, weight: 80 }, { reps: 6, weight: 85 }, { reps: 4, weight: 90 }]],
    ["bench 80 x 8 and 85 x 6", "bench", [{ reps: 8, weight: 80 }, { reps: 6, weight: 85 }]],
    ["bench 80 for 8, 85 for 6", "bench", [{ reps: 8, weight: 80 }, { reps: 6, weight: 85 }]],
    ["bench eighty for eight, eighty five for six", "bench", [{ reps: 8, weight: 80 }, { reps: 6, weight: 85 }]],
    ["bench 3x8 80 1 rir", "bench", Array(3).fill({ reps: 8, weight: 80, rir: 1 })],
    ["bench 3x8 80 2 reps in reserve", "bench", Array(3).fill({ reps: 8, weight: 80, rir: 2 })],
    ["ran 5k", "run", [{ distance: 5, distanceUnit: "km" }]],
    ["run 5k in 25:30", "run", [{ distance: 5, distanceUnit: "km", durationSeconds: 1530 }]],
    ["run 5 km in 25 minutes", "run", [{ distance: 5, distanceUnit: "km", durationSeconds: 1500 }]],
    ["run 3 miles in 24 minutes", "run", [{ distance: 3, distanceUnit: "miles", durationSeconds: 1440 }]],
    ["plank 3 x 1 minute", "plank", Array(3).fill({ durationSeconds: 60 })],
    ["wall sit 2 sets of 45 seconds", "wall sit", Array(2).fill({ durationSeconds: 45 })],
    ["pull ups 3 x 8 plus 10 kilos", "pull ups", Array(3).fill({ reps: 8, weight: 10, weightUnit: "kg" })],
    ["chin up minus 20 kg 3x8", "chin up", Array(3).fill({ reps: 8, weight: -20, weightUnit: "kg" })],
];

describe("parseQuickLog: how people really type", () => {
    it.each(REAL)("%s", (input, name, sets) => {
        const parsed = parseQuickLog(input);
        expect(parsed.unrecognized).toEqual([]);
        expect(parsed.name).toBe(name);
        expect(parsed.sets).toEqual(sets.map(set));
    });
});

describe("parseQuickLogLine: more ways to separate exercises", () => {
    it.each([
        ["squat 5x5 100, bench 5x5 80", ["squat", "bench"]],
        ["squat 5x5 100 then bench 5x5 80", ["squat", "bench"]],
        ["squat 5x5 100 + bench 5x5 80", ["squat", "bench"]],
        ["squat 5x5 100 & bench 5x5 80", ["squat", "bench"]],
        ["bench 3x8 80, squat 3x5 100", ["bench", "squat"]],
        ["squat 100x5, 105x5, 110x3", ["squat"]],
        ["bench 80 for 8, eighty five for 6", ["bench"]],
        ["run 5 km in 25 minutes and 30 seconds", ["run"]],
        ["pull up +10 3x8", ["pull up"]],
        ["sandbag carry 3x20m 40kg", ["sandbag carry"]],
    ])("%s", (input, names) => expect(parseQuickLogLine(input).map(e => e.name)).toEqual(names));
});

describe("one weight per set", () => {
    const w = (reps: number, ...weights: number[]) => weights.map(weight => ({ reps, weight }));
    it.each([
        ["bench 3x8 60 80 40", w(8, 60, 80, 40)],
        ["bench 3x8 60, 80, 40", w(8, 60, 80, 40)],
        ["bench 3 sets of 8 at 60 80 40", w(8, 60, 80, 40)],
        ["bench three by eight sixty eighty forty", w(8, 60, 80, 40)],
        ["bench 2x5 100 110", w(5, 100, 110)],
        ["bench 8/8/6 60 70 80", [{ reps: 8, weight: 60 }, { reps: 8, weight: 70 }, { reps: 6, weight: 80 }]],
    ])("%s", (input, sets) => {
        const parsed = parseQuickLog(input);
        expect(parsed.unrecognized).toEqual([]);
        expect(parsed.sets).toEqual(sets.map(set));
    });

    it("keeps units per weight", () => {
        expect(parseQuickLog("bench 2x5 100kg 110kg").sets).toEqual([{ reps: 5, weight: 100, weightUnit: "kg" }, { reps: 5, weight: 110, weightUnit: "kg" }].map(x => set(x as Expected)));
    });

    it("flags the extra weights when the count doesn't match the sets", () => {
        expect(parseQuickLog("bench 3x8 60 80").unrecognized.map(u => u.text)).toEqual(["80"]);
        expect(parseQuickLog("bench 3x8 60 80 40 20").unrecognized.map(u => u.text)).toEqual(["80", "40", "20"]);
    });
});

describe("decimal commas and per-set reps", () => {
    const reps = (weight: number | null, ...r: number[]) => r.map(n => ({ reps: n, weight }));
    it.each([
        // decimal comma: a weight with one or two digits after it
        ["bench 82,5 kg x 8", "bench", [{ reps: 8, weight: 82.5, weightUnit: "kg" }]],
        ["bench 3x8 82,5kg", "bench", Array(3).fill({ reps: 8, weight: 82.5, weightUnit: "kg" })],
        ["bench 3x8 at 82,5", "bench", Array(3).fill({ reps: 8, weight: 82.5 })],
        ["bench 3x8 @82,5", "bench", Array(3).fill({ reps: 8, weight: 82.5 })],
        // a comma-separated list of reps
        ["bench 8,8,6 at 80", "bench", reps(80, 8, 8, 6)],
        ["bench 8, 8, 6 @ 80", "bench", reps(80, 8, 8, 6)],
        ["bench 8, 8, 6 @80", "bench", reps(80, 8, 8, 6)],
        ["bench 8,8,6 80kg", "bench", [8, 8, 6].map(r => ({ reps: r, weight: 80, weightUnit: "kg" }))],
        ["bench 8/8/6 at 80", "bench", reps(80, 8, 8, 6)],
        ["bench 8/8/6 @ 80", "bench", reps(80, 8, 8, 6)],
        // both at once
        ["bench 8,8,6 at 82,5", "bench", reps(82.5, 8, 8, 6)],
        ["bench 8, 8, 6 at 82,5 kg", "bench", [8, 8, 6].map(r => ({ reps: r, weight: 82.5, weightUnit: "kg" }))],
        ["bench 8,8,6 at 80 rir 2", "bench", [8, 8, 6].map(r => ({ reps: r, weight: 80, rir: 2 }))],
        // lists of weights stay lists of weights
        ["squat 100, 105, 110 rir 2", "squat", [{ weight: 100 }, { weight: 105 }, { weight: 110, rir: 2 }]],
        ["squat 100x5, 105x5, 110x3", "squat", [{ reps: 5, weight: 100 }, { reps: 5, weight: 105 }, { reps: 3, weight: 110 }]],
    ] as [string, string, Expected[]][])("%s", (input, name, sets) => {
        const parsed = parseQuickLog(input);
        expect(parsed.unrecognized).toEqual([]);
        expect(parsed.name).toBe(name);
        expect(parsed.sets).toEqual(sets.map(set));
    });

    it("doesn't take a comma between rep counts for a decimal", () => {
        expect(parseQuickLog("bench 8,5,3 at 80").sets.map(s => s.reps)).toEqual([8, 5, 3]);
    });

    it("keeps the exercise in one piece when the line has decimal commas", () => {
        expect(parseQuickLogLine("bench 3x8 at 82,5 and curls 3x12 at 14,5").map(e => e.sets[0].weight)).toEqual([82.5, 14.5]);
    });
});
