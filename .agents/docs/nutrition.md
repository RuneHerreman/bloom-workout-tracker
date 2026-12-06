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
