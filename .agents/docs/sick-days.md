# Sick days (#395)

Marked by hand, on or off: a `SickPeriod` (Domain) has a first day and a last one, or none while it's going. No levels, symptoms
or advice; Bloom may ask, never say, that someone is ill. Periods don't overlap.

- **What asks**: `SickDaySet.Of(uow, user)` (Application) and `useSickPeriods()` (frontend) give no days while Settings → Features →
  **Sick days and injuries** (`modules.sickDays`, default on) is off. Ask those, not the repository, so off changes no number.
- **Left out of**: the baselines of readiness, HRV swings and unusual nights (not the week or nights being judged), and the insight engine.
- **Streaks**: a week or month that missed its target and has a sick day neither counts nor breaks it: goals (`GoalMath`), the
  dashboard (`calculateDashboardStats`). One that made it counts as always. The year review's streak is left alone.
- **The program** follows the calendar. Skipping is an offer (`SkipProgramWorkouts`, `ProgramChange.Sick`), never automatic. Ending
  the period (`EndSickPeriod`) brings back what was skipped after the last sick day, and with workouts skipped asks where to pick up
  (`ProgramReturn`). The answer is a `ProgramShift`: from that Monday the program is so many weeks behind. `programMath.ts` (`weekOf`)
  mirrors `SessionPlanner.WeekOf`. A race program isn't asked: race day doesn't move.
- **Graphs**: a line with an icon above the plot (`TimeChart`'s `activities`, the row a day's sleep and sessions use), from `useSickSpans(from, to)` (`daySpans`, shared with
  injuries); its `label` goes in the chart's `aria-label`. No legend entry: the icon says it. Icons that don't fit beside each other are left out, the lines stay.
  `MetricPage` does this for every graph over dates; a new chart outside it does it itself. Not inside a day, not on small tiles.
- **The question** (Settings → Prompts → `askAboutSickDays`, default off, needs Unusual nights): `GetReadinessOutput.AskAboutSickDays` is the
  first night of the run, once per run (`User.SickQuestionAnsweredOn`).

Tests: `SickPeriodTests`, `TrainingProgramTests`, `GoalsUseCaseTests`, `GetReadinessTests`, `GetAssociationsTests`, `SickDaysApiTests`,
`sickDays.test.ts`, `programMath.test.ts`.
