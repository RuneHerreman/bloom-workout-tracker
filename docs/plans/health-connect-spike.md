# Spike: getting Health Connect data into Bloom (#43)

Status: research done (5 Dec 2026). **Decision: option 1** (Google Health API, built in #42). End-to-end proof with a
real account still to do; see the bottom.

Health Connect is Android's on-device health store. Apps like Samsung Health, Garmin Connect, Oura and Withings write
into it, but **it has no cloud API**: whatever reads it has to run on the phone. Three ways to get that data to Bloom:

| | 1. Google Health API | 2. Bridge app → Bloom | 3. Own companion app |
|---|---|---|---|
| **How** | The adapter from #42 already reads Google Health; Health Connect data may be in there | An existing Android app reads Health Connect on a schedule and POSTs to a URL | A small Kotlin app (WorkManager) that reads Health Connect and calls `/api/ingest` |
| **Build effort** | None (shipped with #42) | Small: one translating endpoint in Bloom | Large: an Android app to write, sign, ship and keep up to date |
| **Reliability** | Google's cloud sync plus our webhooks and daily sync | Depends on the app's background jobs and the phone's battery settings | Same background limits as 2, but under our control |
| **Background sync** | Server-side, phone not involved | Every 15–60 min or at set times (WorkManager / alarms) | Same as 2 |
| **Privacy** | Data goes through Google's cloud first | Phone → your own Bloom directly | Phone → your own Bloom directly |
| **Coverage** | Only what reaches Google Health (unconfirmed for third-party apps) | Everything in Health Connect the app is allowed to read | Same as 2 |

## 1. Google Health API

The aggregation docs say the default `all-sources` family covers "all registered first-party and third-party sources",
and that `google-sources` includes "Health Connect". Bloom's adapter (#42) uses the default, so whatever Google Health
holds already comes in.

The open question is whether data that **third-party apps** write into Health Connect on the phone ever reaches Google
Health's cloud. The docs don't say so explicitly, and a community integration warns not to assume every Health Connect
record is exposed. Only a test with a real account settles it: write steps from a third-party app into Health Connect,
connect Google Health in Bloom, and see whether that day's steps arrive with source `GoogleHealth`.

## 2. Bridge app

Several Android apps already do "read Health Connect, POST to a URL":

- **HC Webhook** (`com.hcwebhook.app`, open source, AGPL-3.0): 24 data types including steps, sleep with stages, resting
  heart rate, HRV (RMSSD), weight and body fat. Syncs on an interval (WorkManager, 15 min minimum) or at set times,
  retries 3× with backoff, sends only new records from a rolling 48-hour window. **Custom headers per URL**, so a
  `Authorization: Bearer bloom_pat_…` token works. AGPL only matters for redistributing it; using it is fine.
- **Health Connect Webhook** (Wonkru, Play Store): scheduled sync, manual date-range resend, delivery logs.
- **Life Dashboard**, **HealthConnect Export**: similar, aimed at Home Assistant/MQTT or daily JSON files.

**The catch:** these apps post their own JSON, not Bloom's ingest format. HC Webhook sends one object with
snake_case arrays per type, e.g. `"steps": [{"count": 8421, "start_time": "…", "end_time": "…"}]`,
`"resting_heart_rate": [{"bpm": 52, "time": "…"}]`, `"heart_rate_variability": [{"rmssd_millis": 61.2, "time": "…"}]`.
So Bloom needs a small endpoint that translates that payload into the existing ingest use cases. It's a mapping only:
idempotency, validation and the `ingest:write` scope already exist from #40.

## 3. Companion app

Full control over what is read and how it's sent, but it's a separate Android project: Kotlin, Health Connect permission
flow, background read permission, Play Store or sideloading, and updates whenever Health Connect changes. It hits the
same background limits as the bridge apps, so it isn't more reliable, just ours.

## Health Connect limits that apply to 2 and 3

- **Background reads** need the extra `READ_HEALTH_DATA_IN_BACKGROUND` permission; without it nothing syncs while the app
  is closed.
- **History:** by default an app reads at most 30 days before it was first granted access; older data needs
  `PERMISSION_READ_HEALTH_DATA_HISTORY`. A first sync therefore backfills about a month, not 90 days.
- Battery optimisation can delay or skip background jobs; exempting the app helps.

## Recommendation

1. **First try option 1.** It costs nothing: connect Google Health on a real account and check whether a third-party
   app's Health Connect steps show up. If they do, Health Connect is covered and nothing else is needed.
2. **If not, option 2 with HC Webhook** plus a translating endpoint in Bloom
   (`POST /api/ingest/hc-webhook`, `ingest:write` scope). A day or two of work, versus weeks for option 3.
3. **Option 3 only** if the bridge apps turn out unreliable for months, or Bloom needs something they can't do.

## Proving option 1 (needs a phone and a Google account)

1. In Google Cloud: a project with the **Google Health API** enabled, an OAuth client of type *Web application* with
   redirect URI `<Bloom URL>/api/google-health/callback`, and your Google account added as a test user (Audience page).
2. Set `GoogleHealth__ClientId`, `GoogleHealth__ClientSecret` and `GoogleHealth__RedirectUri` for the API and restart.
3. On the phone: link Google Health to the same Google account, and let a **third-party** app (not Fitbit or Google)
   write steps into Health Connect.
4. In Bloom: Profile → Connected apps → Connect Google Health.
5. Check: that day's steps appear in Insights → Health, "From Google Health". If they do, option 1 covers Health Connect.
   If only Google/Fitbit days arrive, third-party Health Connect data doesn't reach the cloud: fall back to option 2.

The proof goes through the Google Health adapter rather than `/api/ingest`; both land in the same health records.

## Sources

- [Google Health API: aggregate data (data source families)](https://developers.google.com/health/aggregate-data)
- [Google Health API vs Health Connect (Open Wearables)](https://openwearables.io/blog/google-health-api-and-google-health-connect-difference)
- [HC Webhook (GitHub)](https://github.com/ya-breeze/health-connect-webhook) and its [payload format](https://github.com/ya-breeze/health-connect-webhook/blob/main/docs/webhook.md)
- [Health Connect Webhook (Play Store)](https://play.google.com/store/apps/details?id=com.wonkru.healthconnectwebhook)
- [Health Connect: read raw data, background and history limits](https://developer.android.com/guide/health-and-fitness/health-connect/develop/read-data)
- [Terra: why Health Connect background delivery stops](https://docs.tryterra.co/help-center/help-topics/no-data/webhooks-background-delivery-stopping/healthconnect-no-background-delivery)
