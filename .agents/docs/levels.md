# Levels

Beginner to Elite under a lift's PR and a run's best time (`features/levels`), behind `feedback.peerComparison` (off by default).

- A lift's level is of the **PR as it was lifted**, all time, never the estimated 1RM; so it only shows on the PR tab. Age is
  the age on the day, body weight is today's.
- Squat, bench press and deadlift from the exercise catalogue only, and 1 mile, 5 km, 10 km, half and full marathon. Ages 18 and up.
- `tables.ts` is generated: `scripts/level-tables.py` says from which files and how. Don't edit it by hand, and don't take
  figures from Strength Level, whose terms forbid it.
- Intermediate, Advanced and Elite for lifts are the 10th, 50th and 90th percentile of people who compete. Novice (70% of
  Intermediate) and the running steps (40, 50, 60, 70% of the age standard) are our own; `/methods#peer-norms` says so.
- No "Master" level: in both sports that is an age group.
