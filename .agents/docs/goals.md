# Goals (#80)

- A `Goal` (Domain) is one target: body weight, body fat, a lift (e1RM or weight × reps), a cardio time over a distance,
  sessions a week or km a month. Not the nutrition goal (`features/food`), which sets the calorie targets.
- **Evaluated when goals are read** (`GetGoals` → `GoalHistory` + the pure `GoalMath`), so there's no job: with the module
  off nothing runs, and whatever path data arrives by (log, sync, import) counts.
- **Reached follows the data**: the date is the day of the data that met the target, between start and deadline. Fix a typo
  and the goal is open again. Archived goals aren't evaluated.
- A body weight goal's date starts from `WeightTrend.Current` (the trend moved on for the days it trails), not the trend itself.
- Sessions a week and km a month count weeks/months **in a row**.
- The Goal reached notification only sets `announce`; the dashboard shows it until `POST goals/{id}/seen`.
- A lift goal on a bodyweight exercise is the **total load** (body weight included, see `logging.md`).
