# Hybrid plans aimed at a race (#352)

- A `ProgramDay` holds a strength template, a cardio session (`CardioSessionId`) or both; `LongRun` and `FuelRehearsal` need the session.
- `ProgramWeek.CardioKm` is the week's cardio volume; a deload week is the recovery week. `TrainingProgram.ValidateState` refuses a week over
  `ProgramWeek.MaxNextKm` (+10%, rounded down to 0.1 km) of the last non-recovery week; the message offers that value. `programMath.ts` mirrors it for the editor.
- Starting with a race (`SetProgramStart`, `RaceId`) sets `EndDate` to race day and ends the plan there. The frontend then creates the `CardioTime` goal
  (`raceGoal.ts`): its countdown and predicted time come from the goal itself. Races stay under Cardio fuel.
- A fuel rehearsal session uses the race's rate (`rehearsalRate`). Carb loading (`CarbLoading`): 8 g/kg the day before and 2 g/kg at the race breakfast for a race over 90 min,
  only with Nutrition, Cardio and Cardio fuel on.
- Cardio off hides cardio days (the strength part stays); Goals off skips the goal. Nothing is deleted. Readiness swaps: `feedback.readinessSwaps`.
