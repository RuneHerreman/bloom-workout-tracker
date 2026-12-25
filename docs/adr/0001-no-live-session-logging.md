# 1. No live session mode

- Status: accepted
- Date: 25 December 2026

## Context

Many workout apps have a live session: a screen you keep open while you train, where you tick off each set, a rest timer
starts by itself, and unticked sets are questioned when you finish. It came up as an idea for Bloom, partly because an empty
field in the logbook takes its suggested value on save, so Bloom can't tell a set you did as planned from one you skipped.

## Decision

Bloom does not get a live session mode. That means no ticking off sets, no rest timer inside a session, no separate
session screen, and no question about unticked sets on save.

Logging stays as it is: you fill in the logbook, during or after training, and an empty field takes the suggestion shown
in it (`SetHint`, `resolveHints`).

## Consequences

- One way to log, the same in the gym and afterwards.
- A planned set you skipped has to be removed, or it is saved with the suggested numbers. That is accepted.
- Bloom doesn't know when a set was done or how long you rested, so nothing should be built that needs it. A session's
  length comes from its start and save times, a recording or what you enter.
- Don't propose or build parts of this again (in issues, audits or by an agent) unless the owner reopens the decision.
  A new decision gets its own ADR that replaces this one.
