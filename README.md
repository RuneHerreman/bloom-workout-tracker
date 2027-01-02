# Bloom

> Self-hosted tracker for training and health data. Strength, cardio, sleep, recovery and food, in your own database.

[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![.NET](https://img.shields.io/badge/.NET-10-512BD4?style=flat-square&logo=dotnet&logoColor=white)](https://dotnet.microsoft.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com)

![Dashboard overview](docs/dashboard.webp)

## What Bloom is

Training data usually ends up spread over several apps: a lifting log, Strava, a watch, a food tracker. Each one sees
its own part. Bloom brings it together on a server you run yourself, so you can see how it relates: how sleep goes
with your lifts, or what your intake and weight trend say about your actual energy expenditure.

A few principles run through it:

- **Your data, your server.** Everything lives in your own PostgreSQL database. Sources are imported, not rented.
- **Explained, not scored.** Readiness is a state with reasons, not a number out of 100. Every formula has a page
  that explains it, and predictions are backtested against your own history.
- **Follows the data.** Goals, records and trends are derived from what you logged, so fixing a typo updates them.
- **Only what you use.** Every module can be switched off. Off hides it and stops its background work; nothing is deleted.

## Features

**Training**
- Templates with target reps, weight and RIR, or duration and distance for cardio
- Multi-week programs that schedule templates
- Set-by-set logging with supersets, circuits and bodyweight exercises, also offline
- Suggested weights from a pre-session check-in
- Import from Strong, Hevy and FitNotes, with undo

**Cardio and routes**
- Strava sync through push events, with an inbox to accept, merge or dismiss activities
- Activities from intervals.icu, where head units and watches (Magene, Coros, Polar, ...) upload to, and your planned rides on its calendar (OnelapFit sends them to a Magene)
- GPX, TCX and FIT files turned into splits, best efforts and heart-rate zones
- Routes on a map, and side-by-side comparison of activities
- Gear tracking

**Health and nutrition**
- HRV, resting heart rate and sleep from Apple Health and Google Health, compared with your own baseline
- Body weight trend and VO2 max
- Food log with barcode scanning, generic foods and Open Food Facts, meals and recipes, and a MacroFactor import
- Energy expenditure estimated from intake and the weight trend

**Analysis**
- Training load: fitness, fatigue and form from session RPE
- Race time and lift predictions
- Insights on what goes together with performance, such as sleep or food
- Weekly review and year in review
- Calculators for 1RM, macros and cardio fuel

**Integrations**
- MCP server, so Claude or another assistant can read and log your data
- Documented API with personal access tokens and scopes
- Email for password resets and the year in review

The app installs as a PWA and is available in English, Dutch, French and German.

## Screenshots

| | |
|---|---|
| ![Logbook](docs/logbook.webp) | ![Programs](docs/programs.webp) |
| Logged workout with a superset, heart rate per set and notes | Six-week program scheduled through the week |
| ![Activity route](docs/activity-route.webp) | ![Activity analysis](docs/activity-analysis.webp) |
| Route coloured by heart-rate zone, with the weather | Pace, heart rate, elevation and cadence, with time per zone |
| ![Sleep](docs/sleep.webp) | ![Food](docs/food.webp) |
| Sleep stages, regularity and social jetlag | Daily food log with macros against targets |
| ![Insights](docs/insights.webp) | |
| Training, body and nutrition trends | |

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19 · TypeScript · Vite · PWA |
| Backend | ASP.NET Core 10 minimal APIs · Entity Framework Core |
| Architecture | Clean Architecture · ports and adapters · DDD core |
| Database | PostgreSQL 16 |
| Auth | JWT sessions · personal access tokens |
| Deployment | Docker Compose, optionally behind Tailscale |

Every data source is a port with its own adapter, so the domain doesn't know where data came from. The layering is
enforced by architecture tests. See [AGENTS.md](AGENTS.md) for the repo map and conventions.

## Contents

- [Quick start](#quick-start)
- [Self-hosting](#self-hosting)
- [AI assistants (MCP)](#ai-assistants-mcp)
- [Local development](#local-development)

---

## Quick start

You need [Docker](https://www.docker.com/) with Compose.

```bash
git clone https://github.com/RuneHerreman/bloom-workout-tracker.git
cd bloom-workout-tracker/config/local-run
cp .local.env.example .local.env
```

In `.local.env`, set a database password (the same value for `POSTGRES_PASSWORD` and `Database__Password`) and a random
`Jwt__Key` (`openssl rand -hex 32`). Then:

```bash
docker compose up --build -d
```

Open http://localhost:8000 and create an account. The frontend proxies `/api` to the API, which is also on
http://localhost:5080 (local only).

To update, from the same folder:

```bash
git pull
docker compose up --build -d
```

---

## Self-hosting

Two Compose setups ship in `config/`:

| Folder | For |
|---|---|
| `config/local-run` | One machine, ports 8000 (app) and 5080 (API). |
| `config/with-tailscale` | Reachable on your tailnet over HTTPS, optionally with public webhooks. Copy `.tailscale.env.example` to `.tailscale.env` and add a `TS_AUTHKEY`. |

### Environment

Both read their settings from the env file next to the compose file. The ones you need:

| Variable | |
|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | The database. `Database__Username` and `Database__Password` must match. |
| `Jwt__Key` | Random secret for signing sessions, at least 32 characters. |
| `ASPNETCORE_ENVIRONMENT` | `Production`. `Development` adds the API docs and seeds demo users with a known password, so never use it on a real install. |
| `App__RegistrationOpen` | Optional, `true` by default: anyone who can reach your Bloom can make an account. Set it to `false` and restart once everyone has theirs; existing accounts keep working. To add someone later, open it for a moment. |
| `TrustedProxies__0` (`__1`, …) | Optional. Only when a proxy on **another machine** passes requests on to Bloom: its address (`192.168.1.5`) or network (`192.168.1.0/24`). Bloom then sees who is really asking, which its limit on login attempts needs. A proxy on the same machine or in Docker needs nothing. |
| `AllowedOrigins__0` (`__1`, …) | Optional. Another site that may call Bloom's API from the browser with your session, such as `https://app.example.com`. Not needed for Bloom itself. |
| `Strava__ClientId`, `Strava__ClientSecret`, `Strava__RedirectUri` | Optional. Register an app at https://www.strava.com/settings/api; the redirect is `<your Bloom URL>/api/strava/callback`. |
| `IntervalsIcu__ClientId`, `IntervalsIcu__ClientSecret`, `IntervalsIcu__RedirectUri`, `IntervalsIcu__FrontendUrl` | Optional. Apply for an app at https://intervals.icu/oauth/apply (it works once intervals.icu approved it); the redirect is `<your Bloom URL>/api/intervals-icu/callback`, the frontend URL is your Bloom URL. |
| `IntervalsIcu__ApiKeysEnabled` | Optional, `true` by default: people connect intervals.icu with their own API key, without an app there. Set it to `false` on a Bloom that several people use: [their terms](https://www.intervals.icu/api-terms/) ask such an app to use OAuth (the settings above). |

Never commit the env files; they are git-ignored.

### Email (SMTP)

Bloom can send email (password resets, the year in review) through any SMTP server. Without a host, email is simply off:
anything that tries to send logs a warning and moves on, and **Send test email** (Profile, Feedback & prompts) tells
you that email isn't set up. Set these in the env file (never commit real values); `appsettings.json` holds
empty defaults.

| Variable | Default | |
|---|---|---|
| `Email__Host` | empty | SMTP server. Empty = email off. |
| `Email__Port` | `587` | Usually 587 (STARTTLS) or 465 (implicit TLS). |
| `Email__Username` / `Email__Password` | empty | Leave the username empty for a relay without authentication. |
| `Email__FromAddress` | empty | Required, the sender address. |
| `Email__FromName` | `Bloom` | Display name of the sender. |
| `Email__Tls` | `StartTls` | `StartTls`, `SslOnConnect` or `None` (trusted local relay only). |
| `App__BaseUrl` | empty | Where you open Bloom in a browser, e.g. `https://bloom.example.com` (no path). Emails link back to it. Without it, emails that contain a link are not sent. Not the same as `Webhooks__PublicBaseUrl`. |

**Forgotten password.** With SMTP and `App__BaseUrl` set, *Forgot password?* on the login page mails a reset link.
Without them, make one on the server and pass it on; it works once, for an hour:

```bash
docker compose exec bloom-api dotnet Bloom.Main.dll reset-password you@example.com
```

**Year in review email.** People who switch on *Notifications → Year in review email* get one mail in January with a
link to `/year/<previous year>`. It needs SMTP and `App__BaseUrl`. The scheduler checks hourly during January (UTC) and
remembers per user which year was sent in the database, so a restart on New Year's Eve or a week later still delivers
exactly one email per person and year. If email isn't configured nothing is sent and nothing is marked, so the mail
goes out once you fix the configuration (as long as it is still January).

### Generic foods

Food search lists plain foods ("Bananas, raw") before Open Food Facts products, with their common portions as
servings. They come from USDA FoodData Central (public domain), the German BLS (CC BY 4.0, Max Rubner-Institut),
the French Ciqual table (Open Licence, Anses) and the Dutch NEVO-online 2025/9.0 (CC BY 4.0, RIVM). After startup Bloom downloads and imports any of them it doesn't have
yet, in the background; a failure is retried on the next start, and search works meanwhile. Set
`GenericFoods__Seed=false` to never download them.

On a server without internet access, download the files listed in `GenericFoodSeedOptions.cs` yourself and import them:

```bash
docker compose exec bloom-api dotnet Bloom.Main.dll import-generic-foods /tmp/<file> [<file> ...]
```

### Public webhooks

Providers such as Strava push events to Bloom, so they need a public HTTPS URL. Bloom serves every third-party
callback under `/webhooks/*`, deliberately **outside** `/api`, so you can expose that prefix and nothing else:
the app, the API and the login stay private.

| Path | What |
|---|---|
| `GET /webhooks/health` | Anonymous liveness probe (`200 ok`). Use it to check the ingress from outside. |
| `GET/POST /webhooks/strava` | Strava subscription validation and events. Only exists when `Strava__WebhooksEnabled=true`. |
| `POST /webhooks/google-health` | Google Health data-change notifications. Only exists when `GoogleHealth__WebhooksEnabled=true`; requires the configured secret. |

Webhook endpoints are anonymous, rate limited (60 requests per minute per client IP, `429` beyond that) and logged
(method, path, status; never query strings or bodies, which carry verify tokens).

**Configuration** (environment variables, see the `.env.example` files in `config/`):

- `Webhooks__PublicBaseUrl`: the public https base URL without a path, e.g. `https://bloom.your-tailnet.ts.net`.
  Adapters register `<PublicBaseUrl>/webhooks/<provider>` with the provider. Required only when a webhook feature is on;
  the app refuses to start if it is missing or not https.
- `Strava__WebhooksEnabled=true` and `Strava__WebhookVerifyToken=<random string>` (`openssl rand -hex 16`) turn on the
  Strava push subscription. On every start Bloom lists the subscription at Strava and creates it if it does not exist,
  so there is nothing to register by hand. Strava allows one subscription per app: if one exists for another callback
  URL, Bloom logs an error and leaves it alone (delete it at Strava to switch). While a subscription is active the
  sync-on-app-load only runs every 6 hours instead of every 5 minutes, as a safety net for missed events.
- **Google Health** (steps, sleep, resting heart rate, HRV) needs an OAuth client of type *Web application* in a Google
  Cloud project with the Google Health API enabled: `GoogleHealth__ClientId`, `GoogleHealth__ClientSecret` and
  `GoogleHealth__RedirectUri=<your Bloom URL>/api/google-health/callback` (registered on the client). Without them the
  Google Health card is hidden. Without webhooks, connected accounts are caught up every 15 minutes in the background and
  whenever the app opens or comes back to the front (at most every 5 minutes); with webhooks only every 6 hours, as a
  safety net. Data only reaches Google once the watch has synced with its phone app, so nothing can be faster than that.
  While the OAuth client is in *Testing*, Google expires refresh tokens after 7 days; people then reconnect.
- `GoogleHealth__WebhooksEnabled=true` adds near-real-time updates. It also needs `GoogleHealth__ProjectNumber` (the
  project **number**), `GoogleHealth__WebhookSecret=<16+ random characters>` and `GoogleHealth__ServiceAccountKeyPath`
  (a service account JSON key with access to the project). On every start Bloom creates or updates its subscriber
  (`GoogleHealth__SubscriberId`, default `bloom`) for `<PublicBaseUrl>/webhooks/google-health`; Google verifies the
  endpoint while doing so. Each person is subscribed when they connect and unsubscribed when they disconnect; people who
  connected before webhooks were on are subscribed by the next background sync. Google publishes no pricing for the Google Health
  API, only quotas (300 requests a minute per person); webhooks are plain HTTPS calls to your server, no Pub/Sub needed. To set it up:
  1. In the Google Cloud project that holds the OAuth client, note the project **number** (Dashboard → Project info).
  2. IAM & Admin → Service accounts → create one (no roles needed beyond the project), then Keys → Add key → JSON.
     Put the file next to the compose file as `google-health-sa.json` and uncomment the `secrets` lines for it in
     `config/with-tailscale/docker-compose.yml`. Never commit it.
  3. Set the four `GoogleHealth__…` webhook lines and `Webhooks__PublicBaseUrl` in `.tailscale.env`, make sure
     `/webhooks/` is funnelled (Option A or B below), and restart. The log says when the subscriber is registered;
     Profile → Connected apps says "live" once your connection is subscribed.

**Option A: Tailscale Funnel**

The shipped `config/with-tailscale/ts-serve-config.json` funnels `:443`, so the whole app is public there and
`/webhooks/*` works as is (the nginx in that setup proxies `/webhooks/` to the API); set
`Webhooks__PublicBaseUrl=https://<machine>.<tailnet>.ts.net`.

To make **only** the webhooks public, keep `:443` tailnet-only and funnel a second port whose only handler is `/webhooks`
(Funnel publishes a whole `host:port`, not a single path; it allows ports 443, 8443 and 10000):

```json
"TCP": { "443": { "HTTPS": true }, "8443": { "HTTPS": true } },
"Web": {
  "${TS_CERT_DOMAIN}:443":  { "Handlers": { "/":         { "Proxy": "http://127.0.0.1:80" } } },
  "${TS_CERT_DOMAIN}:8443": { "Handlers": { "/webhooks": { "Proxy": "http://127.0.0.1:5000/webhooks" } } }
},
"AllowFunnel": { "${TS_CERT_DOMAIN}:8443": true }
```

Then set `Webhooks__PublicBaseUrl=https://<machine>.<tailnet>.ts.net:8443`. Note that this takes the app itself off the
internet: everyone who uses it must then be on your tailnet. The equivalent CLI on a plain host is
`tailscale serve --bg --https=8443 --set-path /webhooks http://127.0.0.1:5000/webhooks` followed by
`tailscale funnel --bg 8443` (check `tailscale serve --help` for your version; Funnel needs HTTPS and the `funnel` node
attribute in your tailnet policy). Tailscale strips the mount path before proxying, so the proxy target ends in
`/webhooks` to put it back; if `/webhooks/health` returns 404 through Funnel, that is the thing to check.

**Option B: your own nginx in front**

On a public host, add a server block that proxies only `/webhooks/` and refuses everything else:

```nginx
server {
    listen 443 ssl;
    server_name bloom.example.com;
    # ssl_certificate / ssl_certificate_key ...

    location /webhooks/ {
        client_max_body_size 1m;
        proxy_pass http://127.0.0.1:5000/webhooks/;   # the API container
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / { return 404; }
}
```

(`config/with-tailscale/nginx.conf` and `frontend/nginx.conf` also carry a `/webhooks/` location, so the same prefix is
reachable through the bundled frontend proxy.)

**Verify from outside** (e.g. from your phone on mobile data):

```bash
curl -i https://<public host>/webhooks/health      # 200 ok
curl -i https://<public host>/api/users/me          # must NOT be reachable: connection refused / 404
curl -i https://<public host>/                      # same
```

"Unreachable from outside" is a property of this deployment, not of the app; the app's own part (anonymous
`/webhooks/health`, `/api/*` still requiring authentication) is covered by `WebhookTests`.

---

## AI assistants (MCP)

Bloom is an MCP server at `<your Bloom URL>/api/mcp`: connect Claude or another MCP client with a personal access token
and ask it about your training, or have it log for you. Setup for Claude Code and Claude Desktop is in the app under
API reference (`/docs/api`).

---

## Local development

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download), [Node.js](https://nodejs.org/) 22 and Docker. The
devcontainer in `.devcontainer/` has all of it.

Start a database:

```bash
docker run -d --name bloom-dev-db -e POSTGRES_USER=bloom -e POSTGRES_PASSWORD=bloom -e POSTGRES_DB=bloom -p 127.0.0.1:5432:5432 postgres:16
```

Run the API on port 5080 (migrations run on startup):

```bash
dotnet run --project src/Bloom.Main --no-launch-profile -- --urls http://localhost:5080 --environment Development \
  --Database:ConnectionString="Host=localhost;Database=bloom;Username=bloom;Password=bloom" \
  --Jwt:Key=local-development-key-at-least-32-characters
```

Run the frontend:

```bash
cd frontend/bloom
npm install
npm run dev
```

Open http://localhost:5173. The frontend calls the API on http://localhost:5080 unless `VITE_API_BASE_URL` says
otherwise. In Development the API seeds demo users with training history (see `DomainDbSeeder.cs`) and serves its docs
at http://localhost:5080/scalar.

Tests:

```bash
dotnet test BloomWorkoutTracker.slnx   # unit, architecture and integration (integration needs Docker)
cd frontend/bloom && npm run build && npm run lint
node scripts/verify.mjs                # what CI checks, for what you changed
```

The Playwright layout and accessibility suite, the API contract and the rest of the workflow are in
[AGENTS.md](AGENTS.md).
