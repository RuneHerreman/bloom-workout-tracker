# Injuries (#396)

An `Injury` (Domain) is a body area, optionally a side, a first day and a last one (none while it's there), and the user's list of
exercises. Several can run at once. Bloom suggests which exercises to avoid; **the user's list always wins**. It never says training is
safe, names a cause or advises when to return.

- **The list** has `Avoid` true or false per exercise. False means looked at and fine. `InjuryAreas` holds which muscles and cardio an area
  affects; `SuggestInjuryExercises` offers only what the user does (in a template, logged in the last year, or their own). An exercise without
  known muscles is never suggested, but can be added.
- **What asks**: `InjurySet.Of(uow, user)` (Application) and `useInjuries()` (frontend) give nothing while **Sick days and injuries**
  (`modules.sickDays`) is off. Ask those, not the repository.
- **Left out of**: strength insights, the workout insight, lift projections and the projected date of a lift goal, for the affected lifts on those
  days only. Records, reached goals, streaks, volume and the program carry on.
- **Flags** (`useInjuryFlags`, `InjuryFlag`): in a template, on a program day and in a draft log, not in a saved one. "Swap" shows only with a
  good swap (`goodSwap`: the same main muscle, not on any injury's list, not in `notAsSwap`: the area probably affects it and nobody looked).
  "Leave out" is per workout; the template and program never change by themselves.
- **Graphs**: `MetricPage` draws a line with a plaster above the days when it gets an `exerciseId` (`useInjurySpans`): only that exercise's page. Sick days in the
  same row have their own icon; the readout and `aria-label` say which.

Tests: `InjuryTests`, `GetAssociationsTests`, `LiftPredictionTests`, `GoalsUseCaseTests`, `InjuriesApiTests`, `injuries.test.ts`.
