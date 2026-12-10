# Readiness **(tested: `ReadinessMathTests`, `GetReadinessTests`, `ReadinessApiTests`)**

`GET /api/health/readiness?date=` (#88): states with reasons, never a score. Worked out on request, nothing stored.

- `Application/Health/ReadinessMath.cs` is the pure statistics: the **7-day mean** against the personal baseline mean ± SWC
  (`Readiness:SwcFactor`, default 0.5 × the SD of the 7-day rolling mean). Baseline: 60 days (sleep: 30). HRV is computed
  on lnRMSSD and shown in ms.
- 14 days with a reading = provisional, 30 = stable; under 14 the signal has no state.
- **One unusual day doesn't count**: a lone reading more than 2 robust SDs from the median is left out of the week; two or more
  are a pattern and all count.
- **One baseline per source.** The preferred source (`HealthSourcePriority`) with at least 3 readings this week is used; a new
  source starts over, with a `Note`.
- Combined: no signal on its worse side (HRV or sleep below, resting heart rate above) = Normal, one = Reduced, more = Low.
- Off (null) when Training science, Health data or the Readiness card is off.
- Shown on the dashboard's Today card (#79: `features/dashboard/components/TodayWidget.tsx`, words in `today.ts`, tested by `today.test.ts` and `e2e/today.spec.ts`).
