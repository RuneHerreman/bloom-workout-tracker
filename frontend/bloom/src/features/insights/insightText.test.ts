import { describe, expect, it } from "vitest";
import type { InsightData } from "./api.ts";
import { CAVEAT, detectableText, evidence, EXPLANATION, explanation, groups, headline, knows, outcomeAxis, predictorText, tooBigText, workoutNote } from "./insightText.ts";

const insight = (o: Partial<InsightData> = {}): InsightData => ({
    outcome: "Strength", predictor: "LaterThanUsual", effect: 4, low: 2.1, high: 5.8, unit: "Percent", better: true, step: null, stepUnit: null,
    days: 60, groupDays: 24, from: "2026-06-01", to: "2026-12-10", method: "insights-strength", topic: "Hrv", useful: null,
    points: [{ date: "2026-12-01", x: 1, y: 3 }, { date: "2026-12-04", x: 1, y: 1 }, { date: "2026-12-07", x: 0, y: -1 }], weeks: 8, steady: true, exaggeration: null, ...o,
});

const NIGHT_PREDICTORS = ["AlcoholDayBefore", "CaffeineAfternoon", "HoursSinceLastMeal", "SessionBeforeBed", "StepsDayBefore", "MovementDayBefore"];
const NIGHTS = ["NightHrv", "NightRestingHr", "NightSleep"];

const PREDICTORS = ["HrvVsNormal", "RestingHrVsNormal", "SleepLastNight", "SleepThreeNights", "CheckInFatigue", "CheckInSleepQuality",
    "CheckInSoreness", "CheckInStress", "CheckInMood", "TrainingFatigue", "SessionReadinessLow", "LaterThanUsual", "Temperature", "MovementDayBefore"];

describe("insight copy", () => {
    it("shows the effect, the interval and the days", () => {
        expect(headline(insight())).toBe("On days you trained later than usual, your lifts were 4% stronger on average.");
        expect(evidence(insight())).toBe("Steady · 90% interval 2.1 to 5.8% stronger · 60 training days");
    });
    it("calls one that passed fewer than 8 weeks in a row an early sign", () =>
        expect(evidence(insight({ weeks: 3, steady: false }))).toBe("Early sign · 90% interval 2.1 to 5.8% stronger · 60 training days"));
    it("turns a negative interval the right way round", () =>
        expect(evidence(insight({ effect: -3, low: -5, high: -1, better: false }))).toBe("Steady · 90% interval 1 to 5% weaker · 60 training days"));
    it("says faster for fewer seconds per km", () => {
        const run = insight({ outcome: "RunningPace", predictor: "SleepLastNight", effect: -6.4, low: -9, high: -3, step: 1, stepUnit: "Hours", unit: "SecondsPerKm" });
        expect(headline(run)).toBe("With each extra hour of sleep the night before, you ran 6.4 s/km faster at the same heart rate on average.");
        expect(evidence(run)).toBe("Steady · 90% interval 3 to 9 s/km faster · 60 training days");
    });
    it("gives HRV per % and resting heart rate per bpm", () => {
        expect(headline(insight({ predictor: "HrvVsNormal", step: 6, stepUnit: "Percent" })))
            .toBe("With HRV over the week 6% higher against your normal, your lifts were 4% stronger on average.");
        expect(headline(insight({ predictor: "RestingHrVsNormal", step: 2, stepUnit: "Bpm", effect: -3, better: false })))
            .toBe("With resting heart rate over the week 2 bpm higher against your normal, your lifts were 3% weaker on average.");
    });
    it("says what went with the night, in the night's own words", () => {
        const alcohol = insight({ outcome: "NightHrv", predictor: "AlcoholDayBefore", effect: -4.1, low: -6, high: -2, step: 10, stepUnit: "Grams", days: 160, groupDays: null, method: "insights-night-hrv", topic: "Nutrition", better: false });
        expect(headline(alcohol)).toBe("With 10 g more alcohol the day before, your HRV that night was 4.1% lower on average.");
        expect(evidence(alcohol)).toBe("Steady · 90% interval 2 to 6% lower · 160 nights");
        expect(outcomeAxis(alcohol)).toBe("HRV compared with your trend, in %");
        expect(explanation(alcohol)).toContain("Each dot is one night");
        expect(explanation(insight())).toBe(EXPLANATION);
        expect(headline(insight({ outcome: "NightRestingHr", predictor: "SessionBeforeBed", effect: 2, better: false })))
            .toBe("On days a session ended within 3 hours of falling asleep, your resting heart rate that night was 2% higher on average.");
        expect(headline(insight({ outcome: "NightSleep", predictor: "CaffeineAfternoon", effect: -3, step: 100, stepUnit: "Milligrams", better: false })))
            .toBe("With 100 mg more caffeine after 14:00 the day before, you slept 3% shorter that night on average.");
        expect(detectableText({ outcome: "NightHrv", predictor: "StepsDayBefore", effect: 3, unit: "Percent", step: 2000, stepUnit: "Steps", topic: null }))
            .toBe("With 2,000 more steps the day before: about ±3%");
    });
    it("leaves out what it has no words for", () => {
        expect(knows(insight({ predictor: "Moon" }))).toBe(false);
        expect(knows(insight({ outcome: "Juggling" }))).toBe(false);
    });

    it("says how small a link wouldn't have shown up, per hour of sleep or in seconds per km", () => {
        const d = { outcome: "Strength", predictor: "SleepLastNight", effect: 4.2, unit: "Percent", step: 1, stepUnit: "Hours", topic: "Sleep" as const };
        expect(detectableText(d)).toBe("With each extra hour of sleep the night before: about ±4.2%");
        expect(detectableText({ ...d, outcome: "RunningPace", effect: 7, unit: "SecondsPerKm" }))
            .toBe("With each extra hour of sleep the night before: about ±7 s/km");
    });

    it("says a size that only just passed is probably smaller, and nothing for a clear one", () => {
        expect(tooBigText(insight({ exaggeration: 1.7 }))).toBe("It only just passed, so the real size is probably about 40% smaller.");
        expect(tooBigText(insight({ exaggeration: 3 }))).toBe("It only just passed, so the real size is probably much smaller.");
        expect(tooBigText(insight())).toBeNull();
    });

    it("never says one thing brings about the other", () => {
        const causal = /\b(caus\w*|because|due to|thanks to|leads? to|led to|results? in|makes?|made|improv\w*|boost\w*|increas\w*|decreas\w*|reduc\w*|helps?|hurts?|effects? of|affects?|impact\w*|so you (should|can)|should)\b/i;
        const copy = [EXPLANATION, CAVEAT, tooBigText(insight({ exaggeration: 1.5 }))!, tooBigText(insight({ exaggeration: 3 }))!, ...["Within", "Above", "Below", null].flatMap(hrv => [2, -2, 0].map(percent => workoutNote({ exerciseId: "x", percent, spread: 3, days: 9, hrv }, "Squat")))];
        for (const predictor of PREDICTORS) for (const outcome of ["Strength", "Volume", "RunningPace"]) for (const better of [true, false]) {
            const i = insight({ predictor, outcome, better, step: 1 });
            expect(knows(i), predictor).toBe(true);
            const t = predictorText(i);
            copy.push(headline(i), evidence(i), outcomeAxis(i), t.more, t.less, t.axis ?? "");
        }
        copy.push(explanation(insight({ outcome: "NightHrv" })));
        for (const predictor of NIGHT_PREDICTORS) for (const outcome of NIGHTS) for (const effect of [3, -3]) {
            const i = insight({ predictor, outcome, effect, better: effect > 0, step: 1 });
            expect(knows(i), predictor).toBe(true);
            const t = predictorText(i);
            copy.push(headline(i), evidence(i), outcomeAxis(i), t.more, t.less, t.axis ?? "");
            copy.push(detectableText({ outcome, predictor, effect: 3, unit: "Percent", step: 1, stepUnit: null, topic: null }));
        }
        for (const predictor of PREDICTORS) for (const outcome of ["Strength", "RunningPace"])
            copy.push(detectableText({ outcome, predictor, effect: 3, unit: "Percent", step: 1, stepUnit: null, topic: null }));
        for (const line of copy) expect(line).not.toMatch(causal);
    });
});

describe("groups", () => {
    it("compares the two kinds of days", () =>
        expect(groups(insight())).toEqual([
            { label: "Later than usual", days: 2, q1: 1.5, median: 2, q3: 2.5 },
            { label: "Other days", days: 1, q1: -1, median: -1, q3: -1 },
        ]));
});

describe("workout note", () => {
    it("gives the difference, the usual spread, n and HRV", () =>
        expect(workoutNote({ exerciseId: "x", percent: 2, spread: 3.1, days: 9, hrv: "Within" }, "Squat"))
            .toBe("Your top Squat set was 2% above your trend (usually within ±3.1%, based on 9 earlier days). HRV was within your normal range."));
    it("leaves HRV out when there is none", () =>
        expect(workoutNote({ exerciseId: "x", percent: -1.5, spread: 3, days: 9, hrv: null }, "Squat")).not.toContain("HRV"));
});
