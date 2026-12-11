# Insight engine **(tested: `InsightEngineTests`, `GetAssociationsTests`, `AssociationsApiTests`)**

`GET /api/insights/associations?today=` (#90): what goes together with how someone performs, in their own last 365 days.
Worked out on request, nothing stored. Null with Training science or Insights off. The UI for it is #91.

- `Application/Insights/InsightEngine.cs` is the pure statistics, `GetAssociations.cs` gathers the data.
- **Outcomes** are in ln, so effects are percentages: each lift's best estimated 1RM of the day (sets ≤ 10 reps), and metres per
  heartbeat for runs. A new one needs a section on `/methods` with the id that `InsightData.Method` carries.
- **Trend**: performance *and* predictor lose their own local line (±28 days) before they are regressed. Detrending only the
  performance would shrink the effect of predictors that come in stretches (HRV) and let creeping ones through.
- **The training day is the unit** (`MinDays` 20, 8 per group): lifts of one day aren't independent.
- **Gates**: Benjamini–Hochberg (q = 0.1) over every pair tested, for all outcomes in one go; 90% block-bootstrap interval
  without 0; more than 0.2 × the SD of the detrended performance.
- **The p-value is a score test**: ordinary cluster-robust errors gave 11-14% of simulated people without any effect an insight.
  After touching the statistics, look at the simulated fluke rates and coverage in `InsightEngineTests`.
- Off topics (`MutedInsightTopics`) and modules aren't tested at all, which also leaves the others more power.
