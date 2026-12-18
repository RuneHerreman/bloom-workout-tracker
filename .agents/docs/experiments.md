# Try it yourself (#316): design, not built yet

An n-of-1 trial (Gabler et al. 2011): one question, sessions assigned at random, length fixed in advance. Insights say what
goes together; because Bloom picks the days here, the result may say "caused". Agree this before any build issue.

## Which questions fit

Something the person decides on the day or the day before, that wears off before the next session, with an outcome Bloom
already measures (strength, or running by effort, both as in [insights.md](insights.md)).

- **Fit**: caffeine before the session; training later (evening vs. morning); more carbs the day before; a nap before;
  a longer warm-up.
- **Don't fit**: sleep hours, HRV, readiness (not chosen on the day, and they carry over); training load or a new
  programme (changes the trend itself, adaptation lasts weeks); creatine and other slow supplements (weeks of washout);
  anything Bloom doesn't measure (soreness, mood: the check-in is unblinded self-report, too easily moved by expectation).

## Design

- **Unit**: the training session. **Outcome**, fixed at the start: every lift of the session, each as its ln e1RM minus its
  own trend (the engine's `±28`-day line and rep bands), averaged; or running by effort for a run question.
- **Randomisation in pairs**: each two sessions in a row get one of each arm in random order, drawn when the first of the pair
  starts. Arms stay balanced at any point, and the pair cancels slow drift. The arm belongs to the *next* session, whenever
  it is; for day-before questions it applies to the day before it.
- **Washout**: none needed for the questions above (gone within a day); a question that needs one doesn't fit.
- **Length** from the person's own noise σ (SD of the detrended outcome over the last 365 days), paired t-test, two-sided
  α = 0.05, 80% power, smallest effect chosen at the start (2% or 3%). Checked by simulation:

  | σ | detect 2% | detect 3% |
  |---|---|---|
  | 1.5% | 11 pairs (22 sessions) | 7 pairs (14) |
  | 2% | 18 pairs (36) | 10 pairs (20) |

  At 3 sessions a week that is 5 to 12 weeks. Under 20 sessions of history (the engine's `MinDays`): no σ yet, can't start.
- **Following the plan**: one yes/no after the session ("No caffeine today?"). Analysed as assigned (intention to treat);
  if under 80% followed, the result says so and says it is weak.

## Analysis

One pre-registered comparison, once, at the last planned pair: the mean of the within-pair differences (arm B − arm A) of the
detrended outcome, with its 95% t interval. Nothing is computed or shown before the end (no peeking); stopping early
abandons it without a result. Words: "Caffeine before training made you about 2% stronger (0.5% to 3.5%)", or "No clear
difference: between −1% and +2.5%". Not blinded: the person knows the arm, so an expectation effect is part of the answer;
the result says so in one line.

## What the user sees and does

- **Start** (from an insight or the insights page): pick a question and the smallest effect, see "about 22 sessions, 7 weeks",
  confirm. One experiment at a time.
- **Each session**: the arm on the Today card and at session start ("Next session: no caffeine"), the same prompt slot as
  the check-in; the yes/no after the session through the existing prompt kinds (`Always` / `TemplateSessionsOnly` / `Never`).
- **Progress**: "pair 6 of 11", never a running result.
- **End**: the result card with the interval, kept in a list of past experiments.
- **Toggle**: Feedback → Experiments, default off. Off hides the card, the prompts and the page, and runs nothing;
  a running experiment pauses (pairs keep their order) and nothing is deleted.

## Open questions for the owner

1. Outcome: the session's lifts averaged (fewer sessions needed), or one chosen lift (clearer, but slower)?
2. Smallest effect: let the person pick 2% or 3%, or fix it at 3% so every experiment fits in about two months?
3. The after-session yes/no: its own Prompts setting, or part of Feedback → Experiments?
4. Stopping early: abandon with no result (as above), or one look halfway with a strict bound (O'Brien–Fleming)?
5. A session missed or not followed: still counts as assigned (as above), or is the pair redrawn and the length extended?
