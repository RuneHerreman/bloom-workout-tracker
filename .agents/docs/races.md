# Races

- A race is `CardioFueling/Race`, one list for every sport (`/races`, `/races/:id`), under the **Cardio** module. Every race counts the same; its `Effort`
  (`AllOut`, `Steady`, `ForFun`) decides how much the plan asks and whether another plan gets an easier week for it. Fuel shows only with Cardio fuel on.
- A triathlon has km and minutes per leg and two transitions; the run is what's left of the goal time (`runMinutes`). It is one race and one plan.
- `Result` holds the time (per leg), how it felt and the workout it was. `resultFromLogs` finds it in the logbook; it's only saved when the user says so.
  "Against the prediction" asks for the prediction as it was two days before, so the race isn't in it.
- `Course` is up to 500 heights of the run, read from a GPX or TCX in the browser. `paceSplits` spreads the goal time at even effort (`slopeCost`, Minetti 2002).

## Plans (`features/races/racePlan.ts`, frontend only)
- Made from the last four weeks (`recentTraining`), counted back from race day: +10% a week at most, every fourth week easier, the long session at most 10%
  over the longest of the last 30 days, one or two weeks of taper. Under `MIN_BUILD_WEEKS` (6) only staying fit and the taper. At most 16 weeks.
- Less time than the full plan: `planVersions` gives both ways to do it (from your level, or joining the full plan partway) and the user picks.
- `ProgramWeek.Distances` says how far each day goes. `withDistance` (app) and `SessionPlanner.WithDistance` (server) put it on the template and **must do the
  same**: one stretch goes further at its pace; intervals get more or fewer repeats, never faster ones.
- `createPlan` makes the templates it needs and reuses the ones from an earlier race. A template's cardio set needs a distance and a duration.

## Proposals (`PlanProposals.tsx`)
Bloom never changes a plan by itself. One question at a time, remembered per device when it's declined:
1. a whole week without its cardio → rebuild the weeks left (`missedWeek`, `rebuiltWeeks`); less than a week only shows the gap;
2. legs within three days before the race → skip it;
3. legs the day before a long or interval session → another day, else a third fewer leg sets (`liftingAdvice`, `ProgramDay.LighterLegs`).
