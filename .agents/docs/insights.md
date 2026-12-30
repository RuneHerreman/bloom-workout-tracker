# Insight engine **(tested: `InsightEngineTests`, `GetAssociationsTests`, `AssociationsApiTests`)**

An experiment with randomly assigned sessions, which may say "caused": [experiments.md](experiments.md) (#316, design only).

`GET /api/insights/associations?today=` (#90): what goes together with how someone performs, in their own last 365 days.
Worked out on request, nothing stored but what people say about an insight (`InsightFeedback`). Null with Training science or Insights off.

- `Application/Insights/InsightEngine.cs` is the pure statistics, `GetAssociations.cs` gathers the data.
- **Food** (#134, `NutritionPredictors.cs`, topic Nutrition) is compared with strength and volume; only complete food days count.
- **Outcomes** are in ln, so effects are percentages: each lift's best estimated 1RM of the day (sets ≤ 10 reps), and for runs the
  speed per share of the heart rate reserve. A new one needs a section on `/methods` with the id that `InsightData.Method` carries.
- **Trend**: performance *and* predictor lose their own local line (±28 days) before they are regressed. Detrending only the
  performance would shrink the effect of predictors that come in stretches (HRV) and let creeping ones through.
- **The weekend** is taken out first: predictor, performance and load each lose the weekend's own mean and the weekdays',
  once per outcome (`WithoutWeekdays`). A heavier Saturday with an hour more sleep before it fooled over a quarter of simulated
  people about sleep; with it taken out at most 1 in 10 (`InsightEngineTests`). Weekend or not, not seven weekdays: each group
  costs a parameter, and seven found a real effect in 40 days for 61% instead of 82% (weekend or not: 79%).
- **The training day is the unit** (`MinDays` 20, 8 per group): lifts of one day aren't independent.
- **Once a week** (#247): `GetAssociations` only takes data from before this week's Monday, and shows what passed with last
  week's data too (`InsightEngine.Confirmed`). Neither alone is enough against repeated looks: a year of weekly looks fooled
  28% with one pass at q = 0.1, 20% with two, and under 10% with two at q = 0.05. Change neither without the simulation.
- **Early sign and steady**: two weeks in a row use nearly the same data, so flukes still add up over the years (31% fooled
  within three years). Two weeks in a row is an early sign, eight steady (`InsightEngine.InARow`, `EarlyWeeks`, `SteadyWeeks`;
  `InsightData.Weeks`/`Steady`); simulated over a year 8.9% see an early-sign fluke and 3.4% a steady one. Earlier weeks are only
  analysed while one of this week's insights has passed every week so far (`StillInARow`), so at most 8 analyses.
- **Gates**: Benjamini–Hochberg (q = 0.05) over every pair tested, for all outcomes in one go; 90% block-bootstrap interval
  without 0; more than 0.2 × the SD of the detrended performance.
- **The p-value is a score test**: ordinary cluster-robust errors gave 11-14% of simulated people without any effect an insight.
  After touching the statistics, look at the simulated fluke rates and coverage in `InsightEngineTests`.
- **HRV and resting HR** are slopes of the 7-day mean minus the baseline (#248), not above/not above: cutting in two loses about a
  third of the data and lumps "below" with "within".
- **Training load is adjusted for** (#250): the day-before training fatigue, the one common cause chosen in advance, is taken out of
  predictor and performance after their trends (Frisch–Waugh–Lovell, one parameter more used up). Also with the Load topic muted.
  Only when the load is known on 90% of the pair's days (`LoadCoverage`) and at least 20: adjusting drops the days without it,
  and load known for only the last 90 days of a year dropped a real link from 100 in 100 people to 13. Not for the pair `TrainingFatigue` itself, and not for anything else. At most one
  insight per outcome and topic (the lowest p-value, `OnePerTopic`); every pair is still tested, so Benjamini–Hochberg is unchanged.
- **Strength sets** (#251): on a lift with RIR logged on 8+ days only sets at RIR ≤ 3 count, and a day without one is no data point
  (`NearFailure`); otherwise every set counts. `GetWorkoutInsight` uses the same series.
- **Low readiness days** (#254): `SessionReadinessLow`, grouped, topic `Readiness`: the `GetSessionReadiness` rule (objective Low
  via `GetReadiness.From`, or the check-in clearly below normal) asked of every training day. Needs 8 low and 8 other days.
- **Rep bands** (#315): a lift with 20+ days of sets of 1-5 reps and 20+ of 6-10 is two series, each with its own trend
  (`StrengthByBand`, `HeavyReps`, `MinBandDays`); otherwise one. The formula reads rep ranges a few percent apart (Nuzzo et al.
  2024). Simulated year, heavy days after a good night, formula 2% apart: a sleep link fooled 98% per lift, 1% per band (4% apart:
  100% and 1%). Alternating heavy and light, a real 1%/h sleep link was found for 68% per lift and 98% per band (4% apart;
  2%: 95% and 98%), fooled 0.5% and 0.7%. The cost: with heavy days after a good night and the formula *agreeing*, 77% instead
  of 99.5% (60 sessions: 54% instead of 92%), as less sleep is left to compare within a band; per lift with a gap finds it
  with 0% of intervals around the real effect. `GetWorkoutInsight` compares a session within its band too.
- **Held-back weights**: with weight suggestions on, a low readiness day holds the suggested weight back and the lighter set reads
  as a weaker day (91% of simulated people who followed it got "about 1% weaker", strength unchanged; 0% with RIR logged). So then
  `SessionReadinessLow` is only asked of the lifts with RIR logged (`RirIsLogged`), as a question of its own.
- **Running by effort** (#313): the day's speed (m/min) per share of the heart rate reserve, (HR − rest) / (max − rest)
  (Vesterinen et al. 2014; `GetAssociations.RunningEconomy`), time-weighted over the day's runs, days under 20% of the reserve
  left out. The heart rate rises in a straight line with speed from about the resting rate, so this stays put when someone
  just runs faster or slower. Metres per heartbeat didn't: with fitness unchanged and runs 3% faster per hour slept, 94% of
  simulated people got a running insight; with the reserve 0%, and 7% with the line meeting zero speed 10 bpm above the resting
  rate. A real 2% per hour change in economy is found for 100% with 90% coverage (`InsightEngineTests`).
- **Rest and max**: the max of the zones in use (set, or from activities or age) and their resting rate, else the 60-day median
  of what devices measured, once per request so every week looked at measures alike. Without both, runs aren't an outcome and
  `AssociationsData.RunningNeeds` says what's missing (only with 8+ run days), which the Cardio page's notes show.
- **Small spreads, steady times, naps** (#317): the SD behind "per one SD" is rounded to whole units, to tenths under 1, so a
  resting heart rate within half a bpm is still tested. `LaterThanUsual` counts from half an hour past the median start; days in
  between are left out. A sleep that ends after noon is a nap and doesn't count as the night's sleep.
- **No time-awake predictor** (#252): hours awake and the time of the session go together with a correlation above 0.7 (when sessions are as steady as the wake time it can drop to 0.6)
  (`HoursAwakeSpikeTests`), so it can't be told apart from `LaterThanUsual`. Don't add it without new evidence.
- **Detectable effect** (#249): every tested pair without an insight gets the smallest effect it could have found at 80% power,
  `(z(1 − α/2) + z(0.8)) × noise / Sxx × step, the noise growing with the effect`, α = q / tested (so on the careful side; `/methods#insights-detectable`).
  `AssociationsData.Detectable`, shown per outcome and topic on the pages that show notes (`InsightNotes reach`); none for NotEnoughData
  or a pair that has an insight. Tested by `InsightEngineTests` (analytic value, 70-90% power).
- **Probably smaller** (#314): only what passes is shown, so a size that only just passed is overstated (Gelman and Carlin 2014,
  type M). `InsightEngine.Exaggeration`: the real z δ with δ + φ(c − δ) / (1 − Φ(c − δ)) = the z seen, c the z of the
  Benjamini–Hochberg threshold applied (Zhong and Prentice 2008); `InsightData.Exaggeration` = z / δ from 1.25, capped at 3, else null.
  Only a sentence in "How do we know?" (`tooBigText`); the number shown isn't shrunk. Simulated (`FixedWeek`): a real 0.5%/h sleep
  link shown is flagged for 70%, 1.5%/h for 0%.
- **The nights** (#322, `NightInsights.cs`, tested by `InsightEngineTests` "nights" and `GetNightInsightsTests`): outcomes `NightHrv`,
  `NightRestingHr`, `NightSleep` (ln RMSSD, ln resting HR, ln minutes asleep, one per night, dated by the wake-up date; a sleep ending after noon is
  a nap), against what the day before held, chosen in advance: `AlcoholDayBefore` (10 g), `CaffeineAfternoon` (caffeine eaten from 14:00, 100 mg),
  `HoursSinceLastMeal` (last food entry to falling asleep, entries after midnight on the morning's own day count), `SessionBeforeBed` (grouped:
  a session ended within 3 h before falling asleep) `StepsDayBefore` (2,000) and `MovementDayBefore` (#394, below). Needs Health data; food predictors need Nutrition on and not
  muted, only **complete** food days, and the times only on days where every entry has one (not midnight, on its own day); alcohol and caffeine
  need 8 days with and 8 without. Outcomes follow the Hrv (HRV, resting HR) and Sleep topics, predictors their own (food: Nutrition,
  session: Load, steps and movement: Movement). The unit is the night, so `Outcome.CountsDays` is false: nights never count towards the training days the page asks for.
  Training fatigue (the evening's, so the day's own session included) is adjusted for like for lifts, over the nights too: in simulation, hard weeks
  bringing late sessions, alcohol and a lower HRV fooled 24% without it, 0.3% with it.
  **Own family at q = 0.02** (`InsightEngine.NightFalseDiscoveryRate`, `Combine`): daily data makes two weeks in a row share nearly all their data, so the
  early sign protects little. A year of weekly looks with two weeks in a row at q = 0.05 fooled 15% of simulated people (a single look 4.5%), at 0.03 9%,
  at 0.02 5.7%. A real 8% lower HRV per 20 g of alcohol was found for 300 of 300 with 91% coverage. Change neither without the simulation.
  Shown on `/insights/sleep`, `/hrv` and `/resting-hr` (`InsightNotes outcomes`), never on a page without an outcome filter (`useInsights.matches`);
  one insight per night outcome *and predictor* (`OnePerTopic`), as these predictors don't say the same; steps and movement do, so at most one of the two. Methods: `insights-night-hrv`,
  `-resting-hr`, `-sleep`. Not sleep stages (wearables measure them poorly, #318).
- **Movement outside training** (#394, `MovementPredictor.cs`): `MovementDayBefore`, per 30 active minutes of the day before, minus the cardio time logged as
  training that day (never below 0), so it isn't the session again. Asked of strength, running and the nights. In the night simulation, with it added:
  18 of 300 people without a link saw an insight in a year of weekly looks, 3 of 400 at a single look, and the alcohol effect was still found 300 of 300.
- **Active minutes** (`/insights/active-minutes`, `activeMinutesModel.ts`, `GetActiveMinutes`): moderate + 2 × vigorous, against the WHO's 150 to 300 a week
  (Bull et al. 2020). Light minutes are shown apart and never count. A month is its average week, so the range fits every bar; a day has no range.
- Off topics (`MutedInsightTopics`) and modules aren't tested at all, which also leaves the others more power.

## Showing them (#91) **(tested: `InsightFeedbackTests`, `InsightFeedbackApiTests`, `insightText.test.ts`, `e2e/insights.spec.ts`)**

- `InsightNotes` (a lift's page, cardio, the sleep, HRV, resting HR, nutrition and load pages (`topic`: Sleep, Hrv, Nutrition, Load + CheckIn), dashboard, this and last week's review) and `WorkoutNote` (a logged workout).
- **One look everywhere** (#309): the cards are the kit's `InsightNote`, `InsightNoteGone`, `InsightReach` and `InsightStack`
  (`components/ui/InsightNote.tsx`, `/dev/ui`); `InsightNotes` only adds the data and the feedback. No per-page styling.
- **Per page**: `InsightNotes page outcomes? topic? max reach? daysNeeded?`. `topic` shows only that topic (`/insights/sleep`: `Sleep`),
  and with the topic muted nothing is fetched. On a metric page it goes in `MetricPage`'s `insights` slot, which is always last.
- **No layout shift**: `InsightStack` keeps the height the block had on that page last time while it loads (`useRememberedHeight`,
  `insights.<page>`), nothing when it was empty; last on the page, so what it shows never pushes anything.
- **Not enough data yet**: the Training page says how many training days are still needed (`InsightNotes daysNeeded`, `useDaysNeeded`).
- **Copy** lives in `features/insights/insightText.ts` and never says one thing brings about the other; a test checks every
  sentence for causal words. A new predictor needs words there and a topic in `GetAssociations.Topics`.
- **Dismissed** = hidden until the effect leaves the interval it had then, per unit of the predictor. Filtered on the server.
- `GET /api/insights/workouts/{id}`: the session's main lift against a trend of only the sessions before it, so it never changes.

## Normal range tags (#327) **(tested: `NoiseFloorTests`, `GetPeriodSummaryTests`, `GetWeightNoiseTests`)**
`NoiseFloor` is the one place that tells a change from day-to-day noise: Hopkins' typical error is the spread of the last
90 days' readings around a straight trend line (8+ readings, else no tag); a change is **clear** beyond 2 × √2 × that error.
Used by the weekly review (PRs judged on estimated 1RM against the lift's own noise, measured on what came before the period;
weight change) and `GET /body/noise` (body page). Feedback → **Insights** (and Training science) off: nothing is worked out
and the API returns null; PRs are still found and celebrated. The frontend only renders `ChangeNoiseTag`, never judges.
