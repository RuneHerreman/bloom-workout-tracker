# Predictions **(tested: `RacePredictionTests`, `LiftPredictionTests`, `GoalsUseCaseTests`, `predictionText.test.ts`, `e2e/insights.spec.ts`)**
Worked out when asked; nothing is stored. Feedback → **Predictions** off: nothing is calculated, asked for or shown, goal dates included.
- **Race times** (`RacePredictor`): Riegel from the last 12 weeks' best efforts of 5 km and up, from the nearest other distance,
  at most 4× the longest. The exponent is 1.06 unless two distances of their own give one between 1.01 and 1.2. A 5 km inside the
  fastest 10 km isn't an effort of its own. Backtested on records only (other runs weren't raced); the range is that typical
  error (at least 2%), or 5% until there are three checks.
- **Lifts** (`TrendProjection`): Theil–Sen on a log-shaped line through the last 12 weeks (8+ sessions over 8+ weeks, the last
  within 4), with an 80% band from the median deviation; never past 12 weeks. The backtest predicts four weeks ahead from every
  week of the past year. The band is for a session; a goal's dates use the narrower one of the line itself.
- **Goal dates**: lift goals use `TrendProjection` (`GoalProgressData.Eta`); other goals keep the straight line in `GoalMath`.

- **Critical speed and D′** (#325, `CriticalSpeed`, `GET /predictions/critical-speed`; tested: `CriticalSpeedTests`, `predictionText.test.ts`):
  distance = CS × time + D′, least squares of distance on time (the variable with the error), through the last 12 weeks' fastest
  1 km, 1 mile, 3 km, 2 mile and 5 km that took 2 to 15 minutes, **one per run** (its longest). Needs two, the longest at least twice the shortest, and D′ above 0;
  otherwise `Gap` says what is missing. **Provisional** when the standard error of CS is above 2%, there are only two efforts, or D′ is outside 50 to 500 m.
  The backtest (5 and 10 km records, from the 12 weeks before each) compares it with Riegel on the same records; `/methods` states
  the result for this person. It does not replace Riegel in the race predictions: that needs the comparison to be seen first.
  Feedback → **Predictions** and Cardio off: nothing is calculated. 1 mile, 3 km and 2 mile were added to `BestEffortCatalogue`
  for it (`ActivityRoute.CurrentVersion` 3, so the backfill rebuilds routes).

## VO2 max estimate (#211) **(tested: `GetVo2MaxEstimateTests`, `e2e/insights.spec.ts`)**
Daniels–Gilbert (`Vo2MaxFormula`) on run best efforts of 3 km and up from the last
90 days; the highest counts. A watch value in the same 90 days replaces it, and the two never share a line. Feedback →
**VO2 max estimate** or Cardio off: nothing is calculated.
