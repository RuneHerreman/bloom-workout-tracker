# Lasting changes (#397) **(tested: `LastingChangesTests`, `GetLastingChangeTests`, `LastingChangeApiTests`, `lastingChange.test.ts`)**

One mark per graph: the latest day in the range on which resting heart rate, HRV, sleep, breathing rate or steps moved to another
level and stayed. `GET /api/health/lasting-change?metric=&from=&to=`, worked out on request, nothing stored. Null with
Feedback → Lasting changes or Health data off. Not weight: that has its own trend.

- `Application/Health/LastingChanges.cs` is the pure rule, `GetLastingChange.cs` gathers the data. Up to 60 days on each side, 14 readings at least.
- **Gates**: 1 day-to-day SD and 5 standard errors (wider with the correlation from day to day) between the averages, and a jump of 3 standard
  errors with a straight line allowed through both sides. Without that last one, seasons gave 3 false marks a year.
- **The day** is the one with the clearest jump, also when it doesn't pass itself (too few days yet): else a ten-day spell is marked from a
  few days before it began. Ranking by the difference between the averages found the exact day for 5 in 10 instead of 7 in 10.
- **False marks a year** (looked at daily): 0.01-0.04 by chance, 0.13 with a day-to-day correlation of 0.7, 0.3-0.5 with strong drift or seasons. A change
  of 2 SDs is found for 4 in 10 after three weeks, 6 in 10 after six. `/methods#lasting-changes` says so: after touching a threshold, look at the
  rates `LastingChangesTests` prints and at that text.
- **Sources** are judged one by one, and only the one the graph shows on that day counts, so a new watch is never a change. Sick days are left out.
  Today's steps too. A firmware update that shifts a source's own numbers can't be told apart.
- HRV is compared in ln, but the averages shown are plain ones. The smallest differences per metric (2 bpm, 10%, 20 min, 0.5, 500) are our own choice.
- **Shown** by `MetricPage` for the metrics in `WATCHED` (`features/insights/lastingChange.ts`): `TimeChart`'s `step` and a legend line. The text says what and
  since when, never why; the test checks every language.
