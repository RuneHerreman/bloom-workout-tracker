# .agents

Vendor-neutral agent configuration for this repo. Project rules live in [`../AGENTS.md`](../AGENTS.md);
this folder holds reusable procedures and reviewer roles that any coding agent can load.

| Folder | Format |
|---|---|
| `skills/<name>/SKILL.md` | A procedure for a recurring task. Front matter: `name`, `description` (when to use it). Body: steps. |
| `agents/<name>.md` | A focused reviewer/sub-agent role. Front matter: `name`, `description`. Body: its instructions. |

Skills:
- `bloom-ui`: build or change UI, live in the browser. `SKILL.md` is how to work, `RULES.md` the design system. Start here for anything in
  `frontend/bloom/src`. `.claude/skills/bloom-ui` only points to it, so Claude Code loads it by itself.
- `add-use-case`: add a feature slice through all layers (domain → use case → controller → route → tests).
- `add-health-data-source`: integrate a new external health/fitness source as a port + adapter.
- `responsive-ui-check`: the layout suite at the end of UI work, and fixing what it reports.
- `ui-design-loop`: a designer and a reviewer agent in rounds, only when asked for.

Agents:
- `architecture-reviewer`: reviews backend changes against the Clean Architecture / DDD rules.
- `ui-designer`: builds a screen from a brief, inside `ui-design-loop`.
- `ui-reviewer`: reviews frontend changes against the UI/UX rules, using the Playwright report.

If your tool expects these in another location, symlink rather than copy so there is one source of truth.
