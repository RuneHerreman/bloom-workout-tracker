# Readiness **(tested: `ReadinessMathTests`, `GetReadinessTests`, `ReadinessApiTests`)**

`GET /api/health/readiness?date=` (#88): states with reasons, never a score. Worked out on request, nothing stored.

- `Application/Health/ReadinessMath.cs` is the pure statistics: the **7-day mean** against the personal baseline mean ± SWC
  (`Readiness:SwcFactor`, default 1 × the SD of the 7-day rolling mean, so about two ordinary weeks in three are inside).
  Baseline: 60 days (sleep: 30), **without the week being judged**. HRV is computed on lnRMSSD and shown in ms.
- 14 days with a reading = provisional, 30 = stable; under 14 the signal has no state.
- **One unusual day doesn't count**: a lone reading more than 2 robust SDs from the median is left out of the week; two or more
  are a pattern and all count.
- **One baseline per source.** The preferred source (`HealthSourcePriority`) with at least 3 readings this week is used; a new
  source starts over, with a `Note`.
- **Combined** (`ReadinessMath.Combined`): each signal's distance in SDs towards its worse side (HRV or sleep below, resting heart
  rate above; at most 3), summed ÷ √signals. From 1.3 = Reduced (about 1 ordinary day in 10), from 2.15 with at least two signals
  outside their range = Low (about 1 in 50). Counting signals that are off instead flagged most ordinary days.
- **Day-to-day variation** (#253, `ReadinessMath.AssessVariation`, `ReadinessData.Variation`): the coefficient of variation of lnRMSSD
  over 7 days against the average of the rolling 7-day CVs of the last 60 days ± the same SWC; same baseline states, lone unusual
  day left out. Only a reason on the card when Above; it does **not** count towards Normal / Reduced / Low.
- Off (null) when Training science, Health data or the Readiness card is off.
- Shown on the dashboard's Today card (#79: `features/dashboard/components/TodayWidget.tsx`, words in `today.ts`, tested by `today.test.ts` and `e2e/today.spec.ts`).

## Check-in and suggested weights (#89) **(tested: `GetSessionReadinessTests`, `SessionReadinessApiTests`, `suggestions.test.ts`, `e2e/readiness.spec.ts`)**

Off by default: Feedback → Weight suggestions, Prompts → Readiness check-in. Both need Training science.

- **Check-in** (`WellnessCheckIn`, one per day): five items 1-5; a 5 is bad for fatigue, soreness and stress, good for sleep
  quality and mood. `Score` turns them the same way round (5-25). Clearly below normal (`WellnessNorm`): at least
  1.5 SD and 3 points under the mean of the last 60 days, once there are 7 earlier ones. Predictors for an insight engine:
  `IWellnessCheckInRepository.ForUser`, a dated series per user.
- **Low** (`GET /api/health/session-readiness`): objective readiness Low, or the check-in clearly below
  normal. Reduced isn't low, but it is named when the check-in is. Skipped check-in = objective data only.
- **Suggested weight** (`features/logbook/suggestions.ts`, in the frontend so it works offline): the RIR-adjusted one
  rep max of the last 6 weeks (else the last session's; `SessionPlanner.Maxes`: the 75th percentile of the sessions' bests, each
  brought to today by their trend, because the single best is mostly the luckiest day) ÷ the mean of Epley and Brzycki at reps + RIR (`bodyMath.ts`),
  rounded down to the exercise's weight step (below). The RIR is the template's target, else last time's. As % of the one rep max:

  | Reps + RIR | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 12 | 15 |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|
  | % | 100 | 95.5 | 92.6 | 89.9 | 87.3 | 84.7 | 82.2 | 79.7 | 77.3 | 75 | 70.4 | 63.8 |

- **Weight step** (#340, `SessionPlanner`, tested in `WeightStepTests`): the user's choice for the exercise
  (`ExerciseWeightSteps` in the preferences JSON), else the largest of 5/2.5/2/1.25 kg (10/5/2.5 lb) that at least 75% of
  the distinct weights logged in its last 5 sessions are a multiple of, else 2.5 kg (5 lb). Rounding is down, on the added
  weight for bodyweight exercises. A back-off is at least a step under the loaded top set, unless a step is over 15% of it
  and the back-off asks for less than a step. Barbell warm-ups keep their own round numbers.
- **Low readiness** holds the weight at last time's, never more than one weight step under the normal suggestion.
- **Back after a break** (a conservative coaching rule, not a research formula): 14+ days without lifting = +1 RIR and one
  set less on exercises with three or more; 28+ days = +2 RIR, and +1 in the session after.
- Everything is a placeholder (`SetHint`, including the target RIR): a typed value wins, an empty field takes it on save.

## Sleep timing (#323) **(tested: `SleepTimingTests`, `GetSleepTimingTests`, `sleepTimingText.test.ts`)**
`SleepTiming` (Application/Health, pure) works out two things from each sleep's start, end and stored UTC offset, so local times
survive a flight or daylight saving: the **Sleep Regularity Index** (share of minutes in the same state, asleep or awake, as 24 h
earlier, as 200 × share − 100, over the last 14 nights: 100 = the same every day, 0 = random; needs 5 nights and at most 2 missing in a row; naps are sleep, awake stage stretches are
awake; days with no sleep are skipped, not counted as awake) and **social jetlag** (|mean mid-sleep on free days − on workdays| over
28 days, free = nights ending on Saturday or Sunday, main night per date only, so naps never move it; needs 3 workday and 2 free
nights). A sleep ending after local noon is a nap, as in `GetAssociations`. An 8 h sleep moved by 12 h every other
night scores about −33, and by 1 h about 83. `GET /health/sleep-timing`; Feedback → **Sleep timing**
(`feedback.sleepTiming`, default on) and Health data off: nothing is worked out. Not an insight predictor yet (follow-up).

## Unusual nights (#324) **(tested: `UnusualNightsTests`, `GetReadinessTests`, `unusualNightsText.test.ts`)**
`UnusualNights` (Application/Health, pure): resting heart rate, breathing rate and skin temperature change. A night is off for
a signal when it is more than 2 robust SDs (with a smallest SD per signal) above the median of the 60 nights before the pair;
two signals off on two nights in a row is reported as `GetReadinessOutput.UnusualNights`, also when readiness itself is off.
30 baseline nights per signal, one source per signal. Feedback → **Unusual nights** (default off) and Health data off: not
worked out. The copy says "unusual" and names the signals, never a cause (EU MDR); a test checks every language. The
false-alarm rates on `/methods` are the ones `UnusualNightsTests` simulates. Not part of Normal / Reduced / Low.
