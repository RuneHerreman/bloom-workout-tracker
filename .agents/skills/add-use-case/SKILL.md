---
name: add-use-case
description: Add a backend feature slice to Bloom (a new command or query exposed over HTTP), through Domain, Application, Infrastructure and Main, with tests. Use when adding or changing an API endpoint or business operation.
---

# Add a use case

Work inside-out; each step compiles on its own.

1. **Domain** (`src/Bloom.Domain/<Aggregate>/`), only if behaviour or state changes.
   - Put invariants in the aggregate as a behaviour method (`workout.Rename(...)`), not in the use case.
   - New concept with its own rules → a value object record in `<Aggregate>/ValueObjects` with a private ctor and
     validating `Create(...)`. New thing worth reacting to → an event in `<Aggregate>/DomainEvents`.
   - New aggregate → also `I<Aggregate>Repository : IRepository<TAggregate, TId>` next to it.
   - Unit test it in `tests/UnitTests/Domain/...`.
2. **Application** (`src/Bloom.Application/<Feature>/<Verb><Noun>.cs`).
   - `public sealed record <Verb><Noun>Input(...)` and `…Output(...)`, then
     `public class <Verb><Noun>(IUnitOfWork uow, ICurrentUser currentUser, ILogger<…> logger) : IUseCase<Input, Output>`.
   - Load through `uow.Repo<IXRepository>()`, call domain behaviour, `Save`, then `await uow.Do(ct)` once.
   - Throw the feature's exception from `Bloom.Shared.Exceptions` for "not found"/"not allowed";
     `BloomExceptionHandler` maps them to HTTP status codes.
   - Need I/O that isn't persistence (an external API, clock, files)? Add a port interface in
     `Contracts/Ports` instead of referencing a framework.
   - Test with the in-memory doubles: `tests/UnitTests/Application/<Feature>/`, base class `ApplicationTestBase`.
3. **Driving adapter** (`src/Bloom.Infrastructure/WebApi/Controllers/<Feature>/<Verb><Noun>Controller.cs`).
   - A `…Request` record with `[FromRoute]/[FromBody]/[FromServices] IUseCase<…> UseCase` and a static class with
     `Invoke(...)` returning `TypedResults`. Translate only; no repositories, no EF.
   - Map it in `Infrastructure/WebApi/Routes.cs` (`.WithName`, `.WithDescription`, auth/rate limiting as siblings).
   - Validation attributes on a `[AsParameters]` record go on the property: `[FromQuery][property: Range(1, 12)] int? Month`
     (on the constructor parameter they break OpenAPI generation). `ApiValidationTests` shows how to test one.
   - Add a request to `http-requests/happy-path/` if useful.
4. **Persistence** (only if the model changed): EF configuration in
   `Infrastructure/Persistence/EntityFramework/Configuration/Domain`, register the repository in
   `Main/Modules/Persistence/EntityFramework/EFCoreServices.cs` (both `AddRepositories` and `AddUnitOfWork`),
   then add a migration (command in AGENTS.md). Add a round-trip test in `tests/IntegrationTests/RepositoryTests.cs`.
5. **Composition root**: register the use case in `Main/Modules/Application/Module.cs`.
6. **API contract**: the endpoint changed `/openapi/v1.json`, so `OpenApiContractTests` fails. Regenerate:
   `UPDATE_OPENAPI=1 dotnet test tests/IntegrationTests --filter OpenApiContractTests`, then `npm run api:types` in
   `frontend/bloom`. Add or update the matching type in the feature's `api.ts` (same name as the C# record) and commit all of it.
7. **Verify**: `node scripts/verify.mjs` with Docker running. Architecture tests tell you if a dependency points the
   wrong way. Read the failure message, it names the rule and the type.
