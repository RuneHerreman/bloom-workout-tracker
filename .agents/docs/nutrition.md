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

## MacroFactor import **(tested: `MacroFactorImportTests`, `MacroFactorImportApiTests`, `macroFactorImport.test.ts`, `e2e/macrofactor.spec.ts`)**
- The browser reads the export (`export/macroFactorImport.ts`): the **food log** (one row per food; dates are Excel
  serials, times day fractions, the first header cell starts with a BOM stored as text) and the **quick export** (a row
  per day with weight and expenditure; its layout is matched by header keywords). MacroFactor is detected before the
  body-table check, because `Serving Weight (g)` looks like a weight log. Opened from the food page as
  `/import?from=macrofactor`, the file must be a MacroFactor export and the error names the expected columns.
- `POST /api/food/import/macrofactor` (`ImportMacroFactor`) refuses with 409 when Nutrition is off. Each food becomes an
  **imported** `FoodEntry` (a quick add with its time, totals and amount for display). A re-import replaces a day's
  imported entries (`FoodDay.ReplaceImported`); a day with entries logged in Bloom is skipped, never mixed.
- Weigh-ins get source `MacroFactor` and are updated on re-import; other sources win. MacroFactor's expenditure goes in
  `ExpenditureHistory.Imported`, apart from Bloom's estimate (stored, not shown yet).
- One `ImportBatch` per import records the food entry ids and food/expenditure dates, so `UndoImportBatch` removes
  exactly what it added.
