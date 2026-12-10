import { useEffect, useState } from "react";
import { getBody, localToday, type BodyEntry } from "../body/api.ts";
import { getHealth, type HealthData } from "../health/api.ts";
import { getExpenditure, getFoodDays } from "../food/api.ts";
import { shiftDate } from "../food/timeline.ts";
import type { ExpenditureData, FoodDaySummaryData } from "../food/types.ts";
import { getBestEfforts } from "../activity/bestEffortsApi.ts";
import type { EffortRecord } from "../activity/bestEfforts.ts";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import { getCardioSeries, getLiftSeries, getMuscleSeries, getTrainingLoad, getTrainingSeries, type CardioSeries, type LiftSeries, type MuscleSeries, type TrainingLoadData, type TrainingSeries } from "./api.ts";
import { rangeStart } from "./range.ts";

export interface Overview {
    weeks?: TrainingSeries;
    months?: TrainingSeries;
    lifts?: LiftSeries;
    muscles?: MuscleSeries;
    cardio?: CardioSeries;
    efforts?: EffortRecord[];
    body?: BodyEntry[];
    health?: HealthData;
    food?: FoodDaySummaryData[];
    load?: TrainingLoadData | null;
    expenditure?: ExpenditureData | null;
}

/**
 * The small series behind the index tiles, each fetched on its own so a slow one doesn't hold the others back. Areas
 * whose module is off aren't asked for.
 */
export function useOverview(): Overview {
    const [o, setO] = useState<Overview>({});
    const nutrition = useFeature("nutrition"), health = useFeature("healthData"), cardio = useFeature("cardio"), science = useFeature("trainingScience");
    const { preferences } = usePreferences();
    const expenditureOn = preferences.feedback.expenditureEstimate;

    useEffect(() => {
        let live = true;
        const today = localToday();
        const put = <K extends keyof Overview>(k: K) => (v: Overview[K]) => { if (live) setO(prev => ({ ...prev, [k]: v })); };
        const ignore = () => {};
        getTrainingSeries(shiftDate(today, -55), today, "Week").then(put("weeks"), ignore);
        getTrainingSeries(rangeStart("6M", today), today, "Month").then(put("months"), ignore);
        getLiftSeries(null, rangeStart("6M", today), today).then(put("lifts"), ignore);
        getMuscleSeries(null, shiftDate(today, -27), today, "Week").then(put("muscles"), ignore);
        if (science) getTrainingLoad(shiftDate(today, -55), today).then(put("load"), ignore);
        getBody().then(put("body"), ignore);
        if (cardio) {
            getCardioSeries(null, shiftDate(today, -55), today, "Week").then(put("cardio"), ignore);
            getBestEfforts().then(put("efforts"), ignore);
        }
        if (health) getHealth(shiftDate(today, -13), today).then(put("health"), ignore);
        if (nutrition) {
            getFoodDays(shiftDate(today, -6), 7).then(put("food"), ignore);
            if (expenditureOn) getExpenditure(today, 8).then(put("expenditure"), ignore);
        }
        return () => { live = false; };
    }, [nutrition, health, cardio, science, expenditureOn]);

    return o;
}
