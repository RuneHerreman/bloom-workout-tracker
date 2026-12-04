# .agents

Vendor-neutral agent configuration for this repo. Project rules live in [`../AGENTS.md`](../AGENTS.md);
this folder holds reusable procedures and reviewer roles that any coding agent can load.

| Folder | Format |
|---|---|
| `skills/<name>/SKILL.md` | A procedure for a recurring task. Front matter: `name`, `description` (when to use it). Body: steps. |
| `agents/<name>.md` | A focused reviewer/sub-agent role. Front matter: `name`, `description`. Body: its instructions. |

Skills:
- `add-use-case`: add a feature slice through all layers (domain → use case → controller → route → tests).
- `add-health-data-source`: integrate a new external health/fitness source as a port + adapter.
- `responsive-ui-check`: verify a UI change at every viewport and fix what the layout suite reports.

Agents:
- `architecture-reviewer`: reviews backend changes against the Clean Architecture / DDD rules.
- `ui-reviewer`: reviews frontend changes against the UI/UX rules, using the Playwright report.

If your tool expects these in another location, symlink rather than copy so there is one source of truth.
