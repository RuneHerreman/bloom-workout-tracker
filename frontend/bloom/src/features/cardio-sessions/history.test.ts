import { describe, expect, it } from "vitest";
import type { LoggedWorkout } from "../logbook/api.ts";
import { isDone, recentPace, sportOfName } from "./history.ts";

const log = (name: string, loggedAt: string, source: string | null, duration = "00:30:00", distance = 6): LoggedWorkout => ({
    id: name + loggedAt, userId: "u", loggedAt, name, note: null, source,
    exercises: [{ exerciseId: "e", order: 0, gpxData: null, sets: [{ type: "Cardio", order: 0, duration, distance, distanceUnit: "km", reps: null, weight: null, weightUnit: null, rir: null }] }],
});

describe("history", () => {
    it("reads the sport from an activity's name", () => {
        expect([sportOfName("Morning Run"), sportOfName("Road Cycling"), sportOfName("Pool Swim"), sportOfName("Push day")]).toEqual(["Run", "Ride", "Swim", null]);
    });
    it("marks a session done by an imported activity of the same sport that day, not by a ride or a manual log", () => {
        const s = { sport: "Run" as const, date: "2027-01-05" };
        expect(isDone(s, [log("Morning Run", "2027-01-05T08:00:00", "strava")])).toBe(true);
        expect(isDone(s, [log("Evening Ride", "2027-01-05T18:00:00", "strava")])).toBe(false);
        expect(isDone(s, [log("Morning Run", "2027-01-05T08:00:00", null)])).toBe(false);
        expect(isDone(s, [log("Morning Run", "2027-01-06T08:00:00", "strava")])).toBe(false);
        expect(isDone({ sport: "Run", date: null }, [log("Morning Run", "2027-01-05T08:00:00", "strava")])).toBe(false);
    });
    it("takes the median pace of the recent runs, nothing for a swim", () => {
        const logs = [log("Run", "2027-01-03T08:00:00", "strava"), log("Run", "2027-01-02T08:00:00", "strava", "00:36:00"), log("Run", "2027-01-01T08:00:00", "strava", "00:24:00")];
        expect(recentPace("Run", logs)).toBe(300);
        expect(recentPace("Swim", logs)).toBeNull();
        expect(recentPace("Ride", logs)).toBeNull();
    });
});
