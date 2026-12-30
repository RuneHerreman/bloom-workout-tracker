# Training load **(tested: `TrainingLoadMathTests`, `GetTrainingLoadTests`, `TrainingLoadApiTests`, `loadText.test.ts`, `e2e/insights.spec.ts`)**

`GET /api/training-load?from=&to=` (#87): daily session-RPE load with fitness, fatigue and form. Worked out on request,
nothing stored. Shown on the Load tab of Insights; every formula is explained on `/methods` (change both together).

- `Application/TrainingLoad/TrainingLoadMath.cs` is the pure maths: load = RPE × minutes; fitness and fatigue move 1/42 and
  1/7 of the way to the day's load (`TrainingLoad:FitnessDays`, `TrainingLoad:FatigueDays`); form = fitness − fatigue.
- **Start-up** (`FromStart`): both averages are divided by the weight they have built up so far, so in the first weeks they are the
  average of the days there are. Starting from 0 made everyone who began logging look overreached.
- **A session without a load is missing, not rest**: a day with only such sessions leaves both averages where they were.
- **Session length**: the recorded length of a session with strength sets; else cardio sets' time (else the recorded activity's
  moving time) and 3 minutes per strength set (`TrainingLoad:MinutesPerSet`). The chart says how many are estimated.
- **Everyday activity** (#392) adds its load too. Not rated: effort is estimated from the average heart rate (route, else recording) as
  a share of the reserve (`TrainingLoadMath.EstimatedEffort`: ACSM classes; the CR-10 number per class is our reading). No heart rate, or
  no max or resting HR: left out, as if it weren't there, never "missing". A day whose workouts all lack a load stays missing.
  `EstimatedLoad` per day and `EstimatedEffort` in the coverage say how much is estimated; other coverage counts and TRIMP are workouts only.
- Under 28 days since the first load: `Building`, no form and no ramp.
- **TRIMP** is a separate cardio detail, never part of fitness. One method for all sessions: Banister with sex, max HR and resting
  HR (the zones', else the devices' median), summed per zone when the time in zones is current (the formula is steep, so an
  average understates intervals), else Edwards on the stored zone times; none without zones or with Cardio off.
- **The ramp is never called an injury risk** (`loadText.test.ts` fails on such words): the evidence doesn't support it.
- Off (null) when Training science is off.

## Muscle recovery **(tested: `MuscleRecoveryTests`, `e2e/insights.spec.ts`)**

`Application/TrainingLoad/MuscleRecovery.cs` (#299) is the pure model, written up on `/methods#recovery` (change both together):
per muscle per session, fractional sets (main 1, helper ½) and the hardest RIR → hours. 36 h light (≤ 3 sets, RIR ≥ 3), else 48 h
+ 3 h per set over 4 (max +12) + 12 h at RIR ≤ 1; +6 h after a lower-body compound; capped at 60 h; then the `RecoverySpeed` setting
(Faster × 0.75, Slower × 1.25). `MuscleRecovery.RestedAt(sets, musclesByExercise, speed)` gives each muscle's (and area's) rested-at
time for Up next (#300). The setting is hidden while Training science is off.
**Up next** is `GetUpNext` (`GET /api/templates/up-next`), used by the dashboard's Today card (cached `getUpNext`/`peekUpNext`,
so it shows offline) and the assistant alike: a template's muscles weigh its planned sets (main 1, helper ½); ready at ≥ 90% rested,
then the one done longest ago by name; otherwise the most rested, with `ReadyAt`. Null when Training science is off.
