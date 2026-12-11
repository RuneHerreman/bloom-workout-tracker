# Access tokens, webhooks, email and scheduled jobs

Read this when you touch auth, provider callbacks, emails or background jobs. Part of AGENTS.md, split out to keep it short.

## Personal access tokens **(tested: `AccessTokenTests`, `AccessTokenAuthTests`)**
- `Authorization: Bearer bloom_pat_…` signs a request in as the token's owner (`Infrastructure/Auth/AccessTokenAuthentication.cs`);
  anything else goes to the cookie/JWT session. Only a SHA-256 of the secret is stored.
- `RequireAuthorization()` also checks a token's scope: GET/HEAD need `read`, other methods `write`. An endpoint for
  something narrower says so with `.RequireScope("ingest:write")`. Account-critical endpoints (managing tokens,
  password, deleting the account) are `.SessionOnly()`: no token may call them, whatever its scopes.


## Signing in and resetting a password **(tested: `PasswordResetTests`, `PasswordResetApiTests`, `e2e/password-reset.spec.ts`)**
- A reset link's secret sits in the URL's fragment, so it reaches no server log; only its hash is stored
  (`PasswordReset`, one per user, an hour, used once). Never log it. It is void once the password changed some other way.
- Asking for a link must not tell whether an address has an account: the request only puts it in `IPasswordResetInbox`, and
  the lookup and the email happen afterwards. Without SMTP or `App__BaseUrl` there's no email, and whoever runs Bloom makes a link with
  `reset-password <email>` (`AuthModule`).
- Two limits: per client address (`AuthRateLimit`, every anonymous endpoint that takes a secret needs it) and wrong
  passwords or reset emails per account (`IAttemptLimit`). Both answer 429 with `Retry-After`.
- The client's address comes from `TrustedProxies`: only private networks are believed, or anyone could make one up.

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
