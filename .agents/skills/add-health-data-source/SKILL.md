---
name: add-health-data-source
description: Integrate a new external health or fitness data source into Bloom (e.g. Garmin, Apple Health export, Oura, Withings, a sleep or HRV feed) as a port + adapter, so it lands in the source-agnostic domain and shows on the dashboard. Use when connecting a new API, file import or wearable.
---

# Add a health data source

Bloom is meant to aggregate many sources into one dashboard. Each source is an adapter behind a port;
the domain stores *what* was measured, never *how it arrived*. **An app that records activities (Garmin, Polar,
Coros, ...) needs no new port or use cases**: implement `IActivitySource` in `Infrastructure/<Source>` like
`StravaActivitySource`, register it as `IActivitySource` in its Main module, and add endpoints that pass its `Name` to
the `Application/ActivitySources` use cases. The steps below are for a new *kind* of data.

## 1. Model the data, not the source
- Does an existing aggregate already fit (`LoggedWorkout` for activities, `BodyMeasurement` for weight/body fat)?
  Extend it rather than inventing a parallel one. Otherwise add an aggregate per *kind of measurement*
  (e.g. `SleepSession`, `RestingHeartRate`), not per vendor.
- Keep a provenance field (`BodyMeasurementSource`-style enum or `ExternalId`) so re-imports are idempotent:
  look up existing external ids before inserting (`ILoggedWorkoutRepository.GetExistingExternalIds`).
- Units are value objects with validation; store one canonical unit and convert at the edge.

## 2. Port
- In `src/Bloom.Application/Contracts/Ports/I<Source>Client.cs`: the operations the use cases need, in
  application terms, returning immutable records defined next to the interface (see `IActivitySource`).
- Mapping from the vendor's records to domain inputs is application logic: an `I<Source>Mapper` port with an
  implementation in `Application/<Source>/` (see `ActivityWorkoutMapper`), unit tested with fixtures.

## 3. Connection state (OAuth/API keys)
- An aggregate like `ActivitySourceConnection` (user id, source, external account id, tokens, expiry, last sync).
- Tokens are **encrypted at rest**: apply `ProtectedTokenConverter` in the EF configuration, like
  `ActivitySourceConnectionConfiguration`. The integration suite has a test proving ciphertext in the table; add one.
- Never log tokens. Config (client id/secret, redirect URI) comes from options in the adapter, set via env vars,
  with placeholders in `appsettings.json`.

## 4. Adapter
- `src/Bloom.Infrastructure/<Source>/`: `<Source>ApiClient : I<Source>Client` (typed `HttpClient`), API DTOs,
  `<Source>Options`. Translate vendor errors into `Bloom.Shared` exceptions; log the vendor's reason.
- File-based sources (exports) implement the same port by parsing an uploaded file instead of calling HTTP.
- Module in `src/Bloom.Main/Modules/<Source>/Module.cs` (`AddHttpClient<I…, …>()`, options, mapper), added to `Modules.cs`.

## 5. Use cases and endpoints
- Connect / disconnect / status / sync / import-all as separate use cases (see `Application/ActivitySources`).
  Follow `.agents/skills/add-use-case`.
- Sync must be safe to repeat and to interrupt: dedupe by external id, save in batches, record `LastSyncedAt`.

## 6. Frontend
- `frontend/bloom/src/features/<source>/api.ts` plus UI in profile (connect) and dashboard/insights (show).
- Dashboard widgets follow the existing `general-widget` structure and the UI rules in AGENTS.md;
  run `.agents/skills/responsive-ui-check`.

## 7. Tests
- Unit: mapper fixtures, use cases with a stub client.
- Architecture: add the new driven port to `DrivenPorts` in `tests/ArchitectureTests/AdapterTests.cs`.
- Integration: repository round-trip (+ token encryption) in `tests/IntegrationTests`.
- Migration added and `Model_has_no_changes_missing_a_migration` green.
