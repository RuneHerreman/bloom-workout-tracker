# Nutrition: expenditure estimate

Read this when you touch the food log, weigh-ins or the expenditure estimate.

## Expenditure estimate **(tested: `ExpenditureTests`, `ExpenditureUseCaseTests`, `WeightTrendTests`, `bodyMath.test.ts`)**
- The maths is one pure module, `Application/Nutrition/Expenditure.cs`: formula start (the macro calculator's numbers),
  then each day a blend toward intake − weight slope × 7700 over 21 days, capped at 50 kcal/day. Only **complete** food
  days count. The weight trend is `Application/Body/WeightTrend.cs`, a port of `bodyMath.ts`; both run
  `tests/Fixtures/weight-trend.json` (generated from the TypeScript), so the chart and the estimate can't drift apart.
- Every path that changes a food day or a weigh-in calls `ExpenditureSync.MarkStale(uow, userId)` before it commits;
  `RecalculateExpenditure` (an `IScheduledJob`, toggle-aware) stores the daily estimates for stale users and nightly.
  `GET /api/food/expenditure` works it out on the spot with the same maths and never writes.

## Goal and weekly check-in **(tested: `CheckInMathTests`, `WeeklyCheckInTests`, `CheckInApiTests`, `e2e/food.spec.ts`)**
- `NutritionTargets` keeps a dated **history** (`DailyTargets`, JSON column): every set applies from a day on and
  replaces anything from that day or later; `On(date)` is what a day shows. Clients send their date (`from`), so
  earlier days keep their targets. Targets from before #111 were migrated with `From = 0001-01-01`.
- The suggestion is pure maths in `Application/Nutrition/CheckInMath.cs`: expenditure ± rate × weight × 7700 / 7, held
  to ±150 kcal of the current target unless the goal changed since the last check-in (`NutritionGoal.GoalChangedAt`),
  never under resting energy × 1.1 (the macro calculator's floor; it wins over the limit). Balanced macros match
  `macroTargets` in `bodyMath.ts`.
- `RunWeeklyCheckIns` (`IScheduledJob`, hourly, UTC weekday) makes one `CheckIn` per user and week (unique index on
  `UserId, WeekStart`); "check in now" (`POST /api/food/check-in`) shares `CheckIns.Prepare`. The email goes out after
  the check-in is committed; email or `App:BaseUrl` missing only logs a warning.
