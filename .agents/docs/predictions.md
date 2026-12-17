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

## VO2 max estimate (#211) **(tested: `GetVo2MaxEstimateTests`, `e2e/insights.spec.ts`)**
Daniels–Gilbert (`Vo2MaxFormula`) on run best efforts of 3 km and up (in practice 5 km, the shortest one timed) from the last
90 days; the highest counts. A watch value in the same 90 days replaces it, and the two never share a line. Feedback →
**VO2 max estimate** or Cardio off: nothing is calculated.
