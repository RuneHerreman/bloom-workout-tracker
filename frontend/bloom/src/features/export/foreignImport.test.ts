import { describe, expect, it } from "vitest";
import { parseImportFile } from "./importData.ts";

const csv = (name: string, lines: string[]) => new File([lines.join("\n")], name, { type: "text/csv" });

describe("weight and distance columns with their unit in the name", () => {
    it.each([["Weight (kg)", "Kg"], ["Weight (lbs)", "Lbs"], ["weight_kg", "Kg"], ["Weight lb", "Lbs"]])("reads %s", async (column, unit) => {
        const p = await parseImportFile(csv("mine.csv", [`Date,Workout,Exercise,${column},Reps`, "2024-03-02,Push,Bench Press,80,8"]));
        expect(p.workouts[0].exercises[0].sets[0]).toMatchObject({ weight: 80, weightUnit: unit, reps: 8 });
        expect(p.unusedColumns).toEqual([]);
    });

    it("names the columns it doesn't use, but not empty ones or the volume of a Bloom export", async () => {
        const p = await parseImportFile(csv("mine.csv", ["Date,Workout,Exercise,Kilos,Reps,Volume (kg),Empty", "2024-03-02,Push,Bench Press,80,8,640,"]));
        expect(p.unusedColumns).toEqual(["Kilos"]);
    });

    it("says which columns it found when the needed ones are missing", async () => {
        await expect(parseImportFile(csv("x.csv", ["Day,Lift", "2024-03-02,Bench"]))).rejects.toThrow("This file has: Day, Lift.");
    });

    it("reads semicolons and decimal commas", async () => {
        const p = await parseImportFile(csv("nl.csv", ["Date;Workout;Exercise;Weight;Reps", "2024-03-02;Push;Bench Press;82,5;8"]));
        expect(p.workouts[0].exercises[0].sets[0].weight).toBe(82.5);
    });
});

describe("Strong", () => {
    const header = "Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE";
    const ios = [
        header,
        '2024-03-02 18:05:00,"Push",1h 5m,"Bench Press (Barbell)",W,40,10,0,0,"","",',
        '2024-03-02 18:05:00,"Push",1h 5m,"Bench Press (Barbell)",1,80,8,0,0,"Paused","Good one",8',
        '2024-03-02 18:05:00,"Push",1h 5m,"Bench Press (Barbell)",Rest Timer,0,0,0,120,"","",',
        '2024-03-02 18:05:00,"Push",1h 5m,"Running",1,0,0,5,1500,"","",',
    ];

    it("asks for the unit, because the file doesn't say", async () => {
        const p = await parseImportFile(csv("strong.csv", ios));
        expect(p.source).toBe("Strong");
        expect(p.bodyUnit).toEqual({ used: "kg", ambiguous: true, median: 80 });
    });

    it("maps sets, warm-ups, RPE and cardio, and leaves rest timers out", async () => {
        const p = await parseImportFile(csv("strong.csv", ios), { bodyUnit: "lb" });
        const [w] = p.workouts;
        expect(p.bodyUnit?.ambiguous).toBe(false);
        expect([w.name, w.loggedAt.getHours(), w.loggedAt.getMinutes()]).toEqual(["Push", 18, 5]);
        expect(w.exercises.map(e => [e.ref.name, e.sets.length])).toEqual([["Bench Press (Barbell)", 2], ["Running", 1]]);
        expect(w.exercises[0].sets[0]).toMatchObject({ marker: "WarmUp", weight: 40, weightUnit: "Lbs" });
        expect(w.exercises[0].sets[1]).toMatchObject({ type: "Strength", marker: null, reps: 8, rir: 2, distance: null });
        expect(w.exercises[1].sets[0]).toMatchObject({ type: "Cardio", distance: 5, distanceUnit: "Miles", duration: "00:25:00" });
    });

    it("reads the Android layout: semicolons, kilograms and metres in the header", async () => {
        const p = await parseImportFile(csv("strong.csv", [
            'Workout #;Date;Workout Name;Duration (sec);Exercise Name;Set Order;Weight (kg);Reps;RPE;Distance (meters);Seconds;Notes;Workout Notes',
            '1;2024-03-02 18:05:00;"Push";3900;"Bench Press (Barbell)";1;80;8;;;;"";""',
            '1;2024-03-02 18:05:00;"Push";3900;"Running";1;;;;5000;1500;"";""',
        ]));
        expect(p.bodyUnit?.ambiguous).toBe(false);
        expect(p.workouts[0].exercises[0].sets[0]).toMatchObject({ weight: 80, weightUnit: "Kg" });
        expect(p.workouts[0].exercises[1].sets[0]).toMatchObject({ distance: 5, distanceUnit: "Km" });
    });
});

describe("Hevy", () => {
    const header = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"';
    it("maps sets, types, supersets and bodyweight", async () => {
        const p = await parseImportFile(csv("workouts.csv", [
            header,
            '"Push","28 Mar 2025, 17:29","28 Mar 2025, 18:30","","Bench Press (Barbell)",0,"",0,"warmup",40,10,,,',
            '"Push","28 Mar 2025, 17:29","28 Mar 2025, 18:30","","Bench Press (Barbell)",0,"",1,"normal",80,8,,,8.5',
            '"Push","28 Mar 2025, 17:29","28 Mar 2025, 18:30","","Push Up",0,"",0,"failure",,20,,,',
            '"Push","28 Mar 2025, 17:29","28 Mar 2025, 18:30","","Running",,"",0,"normal",,,5.2,1800,',
        ]));
        const [w] = p.workouts;
        expect(p.source).toBe("Hevy");
        expect([w.loggedAt.getFullYear(), w.loggedAt.getMonth(), w.loggedAt.getDate(), w.loggedAt.getHours()]).toEqual([2025, 2, 28, 17]);
        expect(w.exercises.map(e => e.group && `${e.group.letter}${e.group.position}`)).toEqual(["A1", "A2", null]);
        expect(w.exercises[0].sets.map(s => [s.marker, s.weight, s.rir])).toEqual([["WarmUp", 40, null], [null, 80, 1]]);
        expect(w.exercises[1].sets[0]).toMatchObject({ marker: "Failure", weight: 0, reps: 20 });
        expect(w.exercises[2].sets[0]).toMatchObject({ type: "Cardio", distance: 5.2, duration: "00:30:00" });
    });
});

describe("FitNotes", () => {
    const file = (weight: string, rows: string[]) => csv("FitNotes_Export.csv", [`Date,Exercise,Category,${weight},Reps,Distance,Distance Unit,Time,Comment`, ...rows]);

    it("makes one workout a day, with cardio rows as cardio sets", async () => {
        const p = await parseImportFile(file("Weight (kg)", [
            "2024-03-02,Flat Barbell Bench Press,Chest,80.0,8,,,,Paused",
            "2024-03-02,Flat Barbell Bench Press,Chest,82.5,6,,,,Hard",
            "2024-03-02,Pull Up,Back,0.0,10,,,,",
            "2024-03-02,Running (Outdoor),Cardio,,,5000,m,0:25:00,",
            "2024-03-04,Plank,Abs,,,,,0:01:30,",
        ]));
        expect(p.source).toBe("FitNotes");
        expect(p.bodyUnit?.ambiguous).toBe(false);
        expect(p.workouts.map(w => [w.name, w.loggedAt.getDate(), w.loggedAt.getHours()])).toEqual([["Workout", 2, 12], ["Workout", 4, 12]]);
        const [bench, pullUp, run] = p.workouts[0].exercises;
        expect(bench.note).toBe("Paused · Hard");
        expect(bench.sets.map(s => [s.type, s.weight, s.weightUnit, s.reps])).toEqual([["Strength", 80, "Kg", 8], ["Strength", 82.5, "Kg", 6]]);
        expect(pullUp.sets[0]).toMatchObject({ weight: 0, reps: 10 });
        expect(run.sets[0]).toMatchObject({ type: "Cardio", distance: 5, distanceUnit: "Km", duration: "00:25:00" });
        expect(p.workouts[1].exercises[0].sets[0]).toMatchObject({ type: "Cardio", distance: null, duration: "00:01:30" });
    });

    it("reads pounds from the header or the unit column, and asks when neither says", async () => {
        const row = "2024-03-02,Squat,Legs,225,5,,,,";
        const header = await parseImportFile(file("Weight (lbs)", [row]));
        expect(header.workouts[0].exercises[0].sets[0].weightUnit).toBe("Lbs");
        const column = await parseImportFile(file("Weight,Weight Unit", ["2024-03-02,Squat,Legs,225,lbs,5,,,,"]));
        expect(column.workouts[0].exercises[0].sets[0].weightUnit).toBe("Lbs");
        expect(column.bodyUnit?.ambiguous).toBe(false);
        const neither = await parseImportFile(file("Weight", [row]));
        expect(neither.bodyUnit).toEqual({ used: "kg", ambiguous: true, median: 225 });
    });
});
