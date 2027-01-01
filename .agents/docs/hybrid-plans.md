# Hybrid plans aimed at a race (#352)

- A `ProgramDay` holds one template: strength, cardio or both. There is no separate cardio session: a structured run is a template whose
  cardio sets carry a `Marker` (`WarmUp`, `Recovery`, `CoolDown`; none = work) and a `CardioTarget` (pace or heart-rate zone). Repeats are written out
  as sets. `LongRun` and `FuelRehearsal` are day marks; the editor offers them on a template with a cardio set.
- `Exercise.Discipline` (`Run`, `Ride`, `Swim`, `Walk`, `Hike`, `Row`; null for sports and machines) says what kind of cardio it is: a swim's pace is
  per 100 m, the fuel card shows for runs and rides. The catalog's come from `CatalogDisciplines` in the seeder.
- `ProgramWeek.CardioKm` is the week's cardio volume; a deload week is the recovery week. `TrainingProgram.ValidateState` refuses a week over
  `ProgramWeek.MaxNextKm` (+10%, rounded down to 0.1 km) of the last non-recovery week; the message offers that value. `programMath.ts` mirrors it for the editor.
- Starting with a race (`SetProgramStart`, `RaceId`) sets `EndDate` to race day and ends the plan there. The frontend then creates the `CardioTime` goal
  (`raceGoal.ts`): its countdown and predicted time come from the goal itself. Races have their own page (`races.md`).
- A fuel rehearsal session uses the race's rate (`rehearsalRate`). Carb loading (`CarbLoading`): 8 g/kg the day before and 2 g/kg at the race breakfast for a race over 90 min,
  only with Nutrition, Cardio and Cardio fuel on.
- The goal hangs on the run that's logged most (`runningExercise`). Changing a race's date moves the plan's `EndDate` and the goal over its distance due that day;
  a race that's deleted, or moved to before the start, leaves the plan to run its weeks (`RaceFollowers`).
- Which logged workout did a planned one (`weekSlots`, `sessionMatch.ts`, frontend only): a link by hand (`ProgramLink`), else its template, else that day's
  closest workout of the same sport from 50% of the distance (or time). Done from 80%, partly done below.
- Cardio off hides the km target and the day marks; Goals off skips the goal. Nothing is deleted. `feedback.readinessSwaps` is unavailable until swaps work on templates.
