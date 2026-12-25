---
name: ui-design-loop
description: Improve a Bloom screen in rounds with two agents, a designer that builds and a reviewer that critiques, until the reviewer has no blocking findings. Use only when the user asks for this loop or for agents; a redesign is otherwise done live with the user (bloom-ui).
---

# Designer ↔ reviewer loop

Two roles, one screen, a few rounds:

- **Designer** (`.agents/agents/ui-designer.md`) changes the code: the brief first, then the reviewer's findings.
- **Reviewer** (`.agents/agents/ui-reviewer.md`, design-critique mode) looks at the screenshots against the brief
  and the references, reads the diff, and answers with findings and a verdict. It never edits code.

The orchestrator (you) keeps the loop going and is the only one who talks to the user.

## Set up once
1. **Brief**: a markdown file the agents share (`<loop>/brief.md`): the goal in the user's words, what "done" looks
   like per screen, reference images (paths), hard constraints (tokens, tests, a11y), what's out of scope, and the
   user's decisions (e.g. "MacroFactor's layout, Bloom's colours"). Agents can't ask the user; settle open
   questions before starting.
2. **References**: copy the user's reference screenshots into `<loop>/reference/`, named by what they show.
3. **Stack**: start `bloom-api-e2e` and `bloom-frontend-e2e` (`.claude/launch.json`; needs `npm run e2e:db`) and leave
   them running for the whole loop. Agents must not start or stop servers.
4. **Baseline**: `node .agents/skills/ui-design-loop/shots.mjs <loop>/round0 --seed food` (once; `--seed` adds a
   realistic day). Add scenarios for other screens to `SCENARIOS` in `shots.mjs`.

## Each round N (stop after the agreed cap, usually 3)
1. Designer: brief + `<loop>/review-(N-1).md` (none in round 1) → code changes, `shots.mjs <loop>/round<N>`,
   a short `<loop>/design-<N>.md` (what changed, what it chose not to do and why).
2. Reviewer: brief + references + `<loop>/round<N>/` + `git diff` → `<loop>/review-<N>.md` with a verdict:
   `APPROVE` (no blocking findings) or `CHANGES` (blocking findings listed first).
3. `APPROVE` → stop. Otherwise next round.

Run the agents one after the other (the designer needs the review); one designer at a time touches the files.

## After the loop
- Run the feature's e2e spec and `node scripts/verify.mjs --e2e` yourself; the agents only run quick checks.
- Show the user the last round's screenshots (phone, desktop, one dark) and the reviewer's remaining non-blocking
  notes. Don't commit unless asked.
- If the screenshots seeded the throwaway e2e database, recreate it (`docker rm -f bloom-e2e-db && npm run e2e:db`):
  some e2e tests expect a user without targets.

## Notes
- The in-app browser pane crops viewports wider than itself, so judge desktop from `shots.mjs` files, not the pane.
- Run `shots.mjs` once at a time: parallel logins time out.
