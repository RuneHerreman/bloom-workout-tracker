import { describe, expect, it } from "vitest";
import { jaroWinkler, matchExercises, recentExerciseIds, similarity, type MatchableExercise } from "./match.ts";

const ex = (id: string, name: string, type = "Strength", isCustom = false): MatchableExercise => ({ id, name, type, isCustom });

const CATALOG = [
    ex("bench", "Bench Press"),
    ex("incline", "Incline Bench Press"),
    ex("dbbench", "Dumbbell Bench Press"),
    ex("squat", "Squat"),
    ex("fsquat", "Front Squat"),
    ex("dl", "Deadlift"),
    ex("rdl", "Romanian Deadlift"),
    ex("ohp", "Overhead Press"),
    ex("bbrow", "Barbell Row"),
    ex("dbrow", "Dumbbell Row"),
    ex("cablerow", "Seated Cable Row"),
    ex("rowmachine", "Rowing Machine", "Cardio"),
    ex("run", "Running", "Cardio"),
    ex("plank", "Plank"),
    ex("crunch", "Crunch"),
    ex("pullup", "Pull Up"),
    ex("mine", "Zottman Curl", "Strength", true),
];
const names = (q: string, recent: string[] = []) => matchExercises(q, CATALOG, recent).map(m => m.exercise.name);

describe("jaroWinkler", () => {
    it("scores identical as 1 and unrelated low", () => {
        expect(jaroWinkler("squat", "squat")).toBe(1);
        expect(jaroWinkler("squat", "xyz")).toBe(0);
        expect(jaroWinkler("martha", "marhta")).toBeCloseTo(0.961, 2);
        expect(jaroWinkler("", "a")).toBe(0);
    });
});

describe("matchExercises", () => {
    it("puts the plain name first: bench -> Bench Press", () => {
        expect(names("bench")[0]).toBe("Bench Press");
    });

    it("understands shorthand", () => {
        expect(names("rdl")[0]).toBe("Romanian Deadlift");
        expect(names("ohp")[0]).toBe("Overhead Press");
        expect(names("dl")[0]).toBe("Deadlift");
        expect(names("db bench")[0]).toBe("Dumbbell Bench Press");
    });

    it("tolerates typos and plurals", () => {
        expect(names("benhc")[0]).toBe("Bench Press");
        expect(names("squats")[0]).toBe("Squat");
        expect(names("deadlfit")[0]).toBe("Deadlift");
        expect(names("pullups")[0]).toBe("Pull Up");
    });

    it("does not fuzzy-match short words inside other names", () => {
        expect(names("run")).toEqual(["Running"]);
    });

    it("finds custom exercises like any other", () => {
        expect(names("zottman")).toEqual(["Zottman Curl"]);
    });

    it("returns nothing for gibberish and empty text", () => {
        expect(names("qqqqzz")).toEqual([]);
        expect(names("   ")).toEqual([]);
    });

    it("offers several matches for an ambiguous name", () => {
        const found = names("row");
        expect(found.length).toBeGreaterThan(2);
        expect(found).toEqual(expect.arrayContaining(["Barbell Row", "Dumbbell Row", "Seated Cable Row"]));
    });

    it("lists the recently used one first among comparable matches", () => {
        expect(names("row", ["cablerow"])[0]).toBe("Seated Cable Row");
        expect(names("row", ["dbrow", "cablerow"])[0]).toBe("Dumbbell Row");
        expect(names("row", ["dbrow", "cablerow"]).indexOf("Seated Cable Row")).toBeLessThan(names("row").indexOf("Seated Cable Row") + 1);
    });

    it("never lets recency beat a clearly better name", () => {
        expect(names("squat", ["fsquat"])[0]).toBe("Squat");
    });

    it("caps the number of matches", () => {
        expect(matchExercises("row", CATALOG, [], 2)).toHaveLength(2);
    });
});

describe("similarity", () => {
    it("is 1 for a name that starts with the text and lower for loose fits", () => {
        expect(similarity("Bench Press", "bench")).toBeGreaterThan(0.95);
        expect(similarity("Incline Bench Press", "bench")).toBeLessThan(similarity("Bench Press", "bench"));
        expect(similarity("Squat", "plank")).toBeLessThan(0.8);
    });
});

describe("recentExerciseIds", () => {
    it("lists exercises latest first, once each, whatever the log order", () => {
        const logs = [
            { loggedAt: "2026-01-01T10:00:00Z", exercises: [{ exerciseId: "a" }, { exerciseId: "b" }] },
            { loggedAt: "2026-03-01T10:00:00Z", exercises: [{ exerciseId: "c" }, { exerciseId: "a" }] },
            { loggedAt: "2026-02-01T10:00:00Z", exercises: [{ exerciseId: "d" }] },
        ];
        expect(recentExerciseIds(logs)).toEqual(["c", "a", "d", "b"]);
        expect(recentExerciseIds([])).toEqual([]);
    });
});

describe("every typed word has to be in the name", () => {
    const names = [ex("idp", "Incline Dumbbell Press"), ex("idc", "Incline Dumbbell Curl"), ex("cc", "Cable Curl"), ex("lc", "Leg Curl")];

    it.each(["incline db curls", "incline db curl", "incline dumbbell curl"])("%s is the curl, not the press", query => {
        expect(matchExercises(query, names)[0].exercise.id).toBe("idc");
        expect(matchExercises(query, names).map(m => m.exercise.id)).not.toContain("idp");
    });

    it("still reads the press as the press, and forgives typos", () => {
        expect(matchExercises("incline db press", names)[0].exercise.id).toBe("idp");
        expect(matchExercises("incline dumbell curl", names)[0].exercise.id).toBe("idc");
    });
});
