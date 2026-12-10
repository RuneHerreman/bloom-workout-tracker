# Training load **(tested: `TrainingLoadMathTests`, `GetTrainingLoadTests`, `TrainingLoadApiTests`, `loadText.test.ts`, `e2e/insights.spec.ts`)**

`GET /api/training-load?from=&to=` (#87): daily session-RPE load with fitness, fatigue and form. Worked out on request,
nothing stored. Shown on the Load tab of Insights; every formula is explained on `/methods` (change both together).

- `Application/TrainingLoad/TrainingLoadMath.cs` is the pure maths: load = RPE × minutes; fitness and fatigue move 1/42 and
  1/7 of the way to the day's load, from 0 (`TrainingLoad:FitnessDays`, `TrainingLoad:FatigueDays`); form = fitness − fatigue.
- **A session without a load is missing, not rest**: a day with only such sessions leaves both averages where they were.
- **Session length**: cardio sets' time (else the recorded activity's moving time); strength sets count 3 minutes each
  (`TrainingLoad:MinutesPerSet`), because a workout doesn't record how long it took. The chart says it's an estimate.
- Under 28 days since the first load: `Building`, no form and no ramp.
- **TRIMP** is a separate cardio detail, never part of fitness. One method for all sessions: Banister with sex, max HR and resting
  HR (the zones', else the devices' median), else Edwards on the stored zone times; none without zones or with Cardio off.
- **The ramp is never called an injury risk** (`loadText.test.ts` fails on such words): the evidence doesn't support it.
- Off (null) when Training science is off.
