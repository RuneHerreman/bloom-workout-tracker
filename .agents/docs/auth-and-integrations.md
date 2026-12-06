# Access tokens, webhooks, email and scheduled jobs

Read this when you touch auth, provider callbacks, emails or background jobs. Part of AGENTS.md, split out to keep it short.

## Personal access tokens **(tested: `AccessTokenTests`, `AccessTokenAuthTests`)**
- `Authorization: Bearer bloom_pat_…` signs a request in as the token's owner (`Infrastructure/Auth/AccessTokenAuthentication.cs`);
  anything else goes to the cookie/JWT session. Only a SHA-256 of the secret is stored.
- `RequireAuthorization()` also checks a token's scope: GET/HEAD need `read`, other methods `write`. An endpoint for
  something narrower says so with `.RequireScope("ingest:write")`. Account-critical endpoints (managing tokens,
  password, deleting the account) are `.SessionOnly()`: no token may call them, whatever its scopes.


## Webhooks (third-party callbacks) **(tested: `WebhookTests`)**
- Provider callbacks live under `/webhooks/<provider>` (never `/api`): that prefix is the only thing the deployment
  exposes to the internet (README, "Public webhooks"). They are anonymous, so the group is rate limited and kept out of
  OpenAPI; verify tokens/subscription ids in the adapter/use case, and re-fetch from the provider instead of trusting payloads.
- Answer within the provider's deadline and hand work to a background inbox port (see `IStravaEventInbox`); a provider
  adapter builds its callback URL from `WebhookOptions.PublicBaseUrl`. Name such ports `*Inbox`, not `*Queue` (CA1711).


## Email and scheduled jobs **(tested: `LayerDependencyTests`, `AdapterTests`, `ScheduledJobHostTests`)**
- Anything that mails goes through `IEmailSender` (port); the MailKit adapter is `Infrastructure/Emailing`. MailKit/MimeKit
  never appear in Domain or Application. Not configured = log a warning and skip (`Send` returns false), never fail the
  request; only a deliberate "send a test" action reports `EmailNotConfiguredException` (409).
- Build messages with `EmailTemplate` (HTML + text, `{{placeholders}}`, values HTML-encoded in the HTML body).
- Work on a schedule is an `IScheduledJob` (port, implemented in Application next to its use case) registered **scoped** in
  the composition root; `ScheduledJobHost` runs it in its own scope when `NextRunAfter` has passed. Due times are in
  memory, so a job makes its own work idempotent. Jobs must also honour the feature toggle (off = no background work).
- Feature folders named `Email` clash with the `Email` value object, so the namespaces are `Emailing`.


## Adding a health data source
Follow `.agents/skills/add-health-data-source/SKILL.md`. Short version: domain model first (source-agnostic),
port in `Contracts/Ports`, adapter in `Infrastructure/<Source>`, mapping in Application, module in Main,
idempotent imports via `ExternalId`, tokens encrypted at rest (see `StravaConnectionConfiguration`).
