# Insight engine **(tested: `InsightEngineTests`, `GetAssociationsTests`, `AssociationsApiTests`)**

`GET /api/insights/associations?today=` (#90): what goes together with how someone performs, in their own last 365 days.
Worked out on request, nothing stored but what people say about an insight (`InsightFeedback`). Null with Training science or Insights off.

- `Application/Insights/InsightEngine.cs` is the pure statistics, `GetAssociations.cs` gathers the data.
- **Food** (#134, `NutritionPredictors.cs`, topic Nutrition) is compared with strength and volume; only complete food days count.
- **Outcomes** are in ln, so effects are percentages: each lift's best estimated 1RM of the day (sets ≤ 10 reps), and metres per
  heartbeat for runs. A new one needs a section on `/methods` with the id that `InsightData.Method` carries.
- **Trend**: performance *and* predictor lose their own local line (±28 days) before they are regressed. Detrending only the
  performance would shrink the effect of predictors that come in stretches (HRV) and let creeping ones through.
- **The training day is the unit** (`MinDays` 20, 8 per group): lifts of one day aren't independent.
- **Once a week** (#247): `GetAssociations` only takes data from before this week's Monday, and shows what passed with last
  week's data too (`InsightEngine.Confirmed`). Neither alone is enough against repeated looks: a year of weekly looks fooled
  28% with one pass at q = 0.1, 20% with two, and under 10% with two at q = 0.05. Change neither without the simulation.
- **Gates**: Benjamini–Hochberg (q = 0.05) over every pair tested, for all outcomes in one go; 90% block-bootstrap interval
  without 0; more than 0.2 × the SD of the detrended performance.
- **The p-value is a score test**: ordinary cluster-robust errors gave 11-14% of simulated people without any effect an insight.
  After touching the statistics, look at the simulated fluke rates and coverage in `InsightEngineTests`.
- **HRV and resting HR** are slopes of the 7-day mean minus the baseline (#248), not above/not above: cutting in two loses about a
  third of the data and lumps "below" with "within".
- **Training load is adjusted for** (#250): the day-before training fatigue, the one common cause chosen in advance, is taken out of
  predictor and performance after their trends (Frisch–Waugh–Lovell, one parameter more used up). Also with the Load topic muted;
  without 20 days of it nothing is adjusted. Not for the pair `TrainingFatigue` itself, and not for anything else. At most one
  insight per outcome and topic (the lowest p-value, `OnePerTopic`); every pair is still tested, so Benjamini–Hochberg is unchanged.
- **Strength sets** (#251): on a lift with RIR logged on 8+ days only sets at RIR ≤ 3 count, and a day without one is no data point
  (`NearFailure`); otherwise every set counts. `GetWorkoutInsight` uses the same series.
- **Low readiness days** (#254): `SessionReadinessLow`, grouped, topic `Readiness`: the `GetSessionReadiness` rule (objective Low
  via `GetReadiness.From`, or the check-in clearly below normal) asked of every training day. Needs 8 low and 8 other days.
- **No time-awake predictor** (#252): hours awake and the time of the session go together with a correlation above 0.7 (when sessions are as steady as the wake time it can drop to 0.6)
  (`HoursAwakeSpikeTests`), so it can't be told apart from `LaterThanUsual`. Don't add it without new evidence.
- **Detectable effect** (#249): every tested pair without an insight gets the smallest effect it could have found at 80% power,
  `(z(1 − α/2) + z(0.8)) × noise / Sxx × step, the noise growing with the effect`, α = q / tested (so on the careful side; `/methods#insights-detectable`).
  `AssociationsData.Detectable`, shown per topic on the Training and Cardio pages (`DetectableNotes`); none for NotEnoughData
  or a pair that has an insight. Tested by `InsightEngineTests` (analytic value, 70-90% power).
- Off topics (`MutedInsightTopics`) and modules aren't tested at all, which also leaves the others more power.

## Showing them (#91) **(tested: `InsightFeedbackTests`, `InsightFeedbackApiTests`, `insightText.test.ts`, `e2e/insights.spec.ts`)**

- `InsightNotes` (a lift's page, cardio, dashboard, this and last week's review) and `WorkoutNote` (a logged workout).
- **Copy** lives in `features/insights/insightText.ts` and never says one thing brings about the other; a test checks every
  sentence for causal words. A new predictor needs words there and a topic in `GetAssociations.Topics`.
- **Dismissed** = hidden until the effect leaves the interval it had then, per unit of the predictor. Filtered on the server.
- `GET /api/insights/workouts/{id}`: the session's main lift against a trend of only the sessions before it, so it never changes.
