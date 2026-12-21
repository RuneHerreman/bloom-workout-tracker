# Bloom

> Self-hosted workout tracker. Plan, log, and analyse your training — strength and cardio.

[![App](https://img.shields.io/badge/App-localhost%3A3000-3E544B?style=flat-square)](http://localhost:3000)
[![API docs](https://img.shields.io/badge/API%20docs-Scalar-3E544B?style=flat-square)](http://localhost:8080/scalar)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![.NET](https://img.shields.io/badge/.NET-10-512BD4?style=flat-square&logo=dotnet&logoColor=white)](https://dotnet.microsoft.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com)

![Dashboard overview](docs/dashboard.webp)

---

## Overview

Bloom is a self-hosted workout tracking application designed for anyone serious about their training. Whether you're focused on strength training or cardio, Bloom helps you plan your workouts, log your performance, and analyze your progress over time. Since it's self-hosted, your data stays on your own infrastructure.

## Features

**Templates** — Build reusable workout routines. Set target reps, weight, and RIR for strength sets, or duration and distance for cardio. Templates load directly into a session so you're not starting from scratch each time.

**Logging** — Record actual reps and weight per set as you go. Every session is timestamped and stored in your own database, giving you a complete history of your training.

**Analytics** — Track volume trends over time, view personal records by exercise, see muscle group breakdowns, and use the built-in 1-rep-max calculator. All derived from your logged data.

**Tools** — Standalone pages for macro calculation and 1RM estimation, useful for planning and reference.

---

## Table of Contents

- [Screenshots](#screenshots)
- [Stack](#stack)
- [Getting Started](#getting-started)
- [Self-hosting](#self-hosting)
- [Local Development](#local-development)
- [Contributing](#contributing)

---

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

---

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19 · TypeScript · Vite |
| Backend | ASP.NET Core 10 (minimal APIs) |
| Database | PostgreSQL 16 |
| Auth | JWT · bcrypt |
| Deployment | Docker Compose |

---

## Getting Started

The fastest way to get Bloom running is with Docker Compose. You'll have the application up and running in just a few minutes.

### Prerequisites

- [Docker](https://www.docker.com/) with Compose

### Quick Start

```bash
git clone https://github.com/RuneHerreman/bloom-workout-tracker.git
cd bloom-workout-tracker
cp .local.env.example .local.env
```

Edit `.env` and set a strong random value for `Jwt__Key` (you can generate one with `openssl rand -hex 32`). Then:

```bash
docker compose up --build -d
```

Once running, access:

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| API | http://localhost:8080 |
| API docs (Scalar) | http://localhost:8080/scalar |

### Stopping and Updating

```bash
docker compose down
git pull
docker compose up --build -d
```

---

## Self-hosting

### Environment Configuration

Before running Bloom, copy `.env.example` to `.env` and configure these values:

**Database**
- `POSTGRES_DB` — Database name (default: bloom)
- `POSTGRES_USER` — Database user (default: bloom_user)
- `POSTGRES_PASSWORD` — Strong password for the database user

**API**
- `ASPNETCORE_ENVIRONMENT` — Set to `Production` for deployment or `Development` for local testing with API docs
- `ASPNETCORE_URLS` — API binding address (default: http://+:5000)
- `Jwt__Key` — Random 64-character secret for JWT signing. Generate with: `openssl rand -hex 32`
- `Jwt__Issuer` — JWT issuer name (default: bloom.workout)
- `Jwt__Audience` — JWT audience name (default: users)

For a production deployment, ensure `Jwt__Key` is a strong random value and never commit your `.env` file.

### Email (SMTP)

Bloom can send email (password resets, the year in review) through any SMTP server. Without a host, email is simply off:
anything that tries to send logs a warning and moves on, and **Send test email** (Profile, Feedback & prompts) tells
you that email isn't set up. Set these as environment variables (never commit real values); `appsettings.json` holds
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

### Generic foods (USDA)

Food search lists plain foods ("Bananas, raw", "Chicken, breast, boneless, skinless, raw") from
[USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets) (public domain) before Open Food Facts products,
with their common portions as servings. The data isn't bundled: download the **Foundation Foods** and **SR Legacy**
JSON zips and import them once (about 8,200 foods, a few seconds). Bloom never calls USDA itself.

```sh
curl -LO https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_2026-10-29.zip
curl -LO https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip
docker compose cp FoodData_Central_foundation_food_json_2026-10-29.zip bloom-api:/tmp/
docker compose cp FoodData_Central_sr_legacy_food_json_2018-04.zip bloom-api:/tmp/
docker compose exec bloom-api dotnet Bloom.Main.dll import-generic-foods /tmp/FoodData_Central_foundation_food_json_2026-10-29.zip /tmp/FoodData_Central_sr_legacy_food_json_2018-04.zip
```

Outside Docker: `dotnet run --project src/Bloom.Main -- import-generic-foods <files>`. Running it again with a newer
download updates the foods; copies people already saved keep their values. Without the import, search works as before.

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

**Configuration** (environment variables, see the `.env.example` files):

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

Bloom is an MCP server at `<your Bloom URL>/api/mcp`: connect Claude (or another MCP client) with a personal access token
and ask it about your training. Setup for Claude Code and Claude Desktop is in the app under API reference (`/docs/api`).

## Local Development

### Prerequisites

- [Docker](https://www.docker.com/) with Compose
- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) (LTS)

### Backend Setup

Start the database container:

```bash
docker compose up bloom-db -d
```

Run the API from the `src/Bloom.Main` directory:

```bash
cd src/Bloom.Main
dotnet run --Database:ConnectionString="Host=localhost;Port=5432;Database=bloom;Username=bloom_user;Password=change_me_strong_password"
```

Use the username and password from your `.env` file. This override is needed because the development configuration expects the Docker-internal hostname.

### Frontend Setup

```bash
cd frontend/bloom
cp .local.env.example .local.env
npm install
npm run dev
```

The frontend will be available at http://localhost:5173 and communicate with the API at http://localhost:8080/api/.

### Running Tests

```bash
dotnet test
```

---

## Database Migrations

If you need to recreate migrations from scratch, delete existing migration files and run:

```bash
dotnet ef migrations add InitialCreate \
  -p src/Bloom.Infrastructure \
  -s src/Bloom.Main \
  --context PostgresDomainDbContext \
  --output-dir Persistence/EntityFramework/Migrations/PostgreSQL
```

---

## Contributing

Contributions are welcome. Please feel free to open issues or submit pull requests.

To contribute:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/your-feature`)
3. Commit your changes (`git commit -am 'Add feature'`)
4. Push to the branch (`git push origin feature/your-feature`)
5. Open a pull request

---

## License

This project is provided as-is. Check the repository for license details.
