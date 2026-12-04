## What and why

<!-- One or two sentences. What changes for the user, or for the codebase? -->

Closes #

## How it was tested

<!-- New or changed tests, and anything checked by hand (device, viewport, dark mode). -->

## Definition of done

<!-- Mirrors AGENTS.md. Tick what applies; strike through (~~like this~~) what doesn't, and say why. -->

- [ ] `node scripts/verify.mjs` passes locally (format, build with warnings as errors, all .NET tests with Docker running, lint, unit tests, knip, generated API types, build)
- [ ] The issue's acceptance criteria are covered by tests
- [ ] UI changed → `node scripts/verify.mjs --e2e` passes and I looked at the report screenshots for phone, tablet and desktop
- [ ] API changed → `openapi.json` regenerated (`UPDATE_OPENAPI=1` on the contract test) and `npm run api:types` committed
- [ ] Schema changed → EF migration added
- [ ] New rule worth keeping → encoded as a test and mentioned in AGENTS.md
- [ ] Nothing out of scope slipped in; follow-ups are separate issues

## Screenshots

<!-- For UI changes: before/after, phone and desktop. -->
