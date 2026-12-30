import { Download } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import { downloadBlob } from "../export/exportData.ts";
import { exampleBlob, exampleJsonText } from "../export/importData.ts";
import DocsPage, { type DocsSection } from "./DocsPage.tsx";
import { Code, CopyButton, FieldTable, type Field } from "./pieces.tsx";
import {t} from "../../i18n/index.ts";

const WORKOUT_FIELDS: Field[] = [
    { name: "id", type: "string", values: t("Up to 100 characters"), notes: t("Optional. If you already have a workout with this id, or this id came in with an earlier import, it is skipped.") },
    { name: "loggedAt", required: true, type: "date-time", values: <>ISO 8601: <code>2026-11-02T18:30:00</code></>, notes: <>{t("Without a zone it is read as your local time;")} <code>…Z</code> {t("or")} <code>+01:00</code> {t("is exact.")}</> },
    { name: "name", required: true, type: "string", values: t("1–200 characters") },
    { name: "note", type: "string | null", values: t("Up to 2000 characters") },
    { name: "exercises", required: true, type: "array", values: t("Exercise objects, in order") },
];

const EXERCISE_FIELDS: Field[] = [
    { name: "exerciseName", required: true, type: "string", notes: t("Your name for the exercise; matched by name like in CSV.") },
    { name: "exerciseId", type: "GUID", notes: t("Optional, never needed. Bloom backups include it; when it exists in your account it's used instead of the name.") },
    { name: "exerciseType", type: "enum", values: "Strength | Cardio | Plyometric", notes: t("Used when the exercise has to be created.") },
    { name: "note", type: "string | null", values: t("Up to 2000 characters") },
    { name: "gear", type: "string[]", values: t("Names") },
    { name: "group", type: "string | null", values: <><code>"A1"</code>, <code>"A2"</code> …</>, notes: t("Superset or circuit: a letter and the position in the group. Bloom backups include it.") },
    { name: "gpx", type: "string", notes: t("Optional GPX track as XML text.") },
    { name: "sets", required: true, type: "array", values: t("Set objects, in order") },
];

const SET_FIELDS: Field[] = [
    { name: "type", required: true, type: "enum", values: "Strength | Cardio | Plyometric" },
    { name: "order", type: "integer", values: t("0 or more"), notes: t("Left out: position in the array.") },
    { name: "marker", type: "enum | null", values: "WarmUp | DropSet | Failure | null", notes: t("null is a normal working set.") },
    { name: "reps", type: "integer", values: t("1 or more"), notes: t("Required for Strength and Plyometric.") },
    { name: "weight", type: "number", values: t("0 or more"), notes: t("Required for Strength and Plyometric. 0 = bodyweight.") },
    { name: "weightUnit", type: "enum", values: "Kg | Lbs" },
    { name: "rir", type: "integer | null", values: "0–10" },
    { name: "distance", type: "number", values: t("Greater than 0"), notes: t("Optional for Cardio.") },
    { name: "distanceUnit", type: "enum", values: "Km | Miles" },
    { name: "duration", type: "string", values: "hh:mm:ss", notes: t("Optional for Cardio.") },
];

const TEMPLATE_FIELDS: Field[] = [
    { name: "name", required: true, type: "string", notes: t("A template whose name you already have (ignoring case) is skipped.") },
    { name: "exercises[].exerciseName / exerciseId / note / gear / group", type: "as above" },
    { name: "exercises[].sets[]", type: "array", notes: <>{t("Planned sets:")} <code>type</code>, <code>order</code>, <code>reps</code>, <code>duration</code>, <code>distance</code>, <code>distanceUnit</code>.</> },
];

const SOURCES = "GoogleHealth, HealthConnect, AppleHealth, Garmin, Polar, Oura, Whoop, Fitbit, FileImport, Ingest";

const INGEST_COMMON: Field[] = [
    { name: "externalId", required: true, type: "string", values: t("1–200 characters"), notes: t("Your id for the record, e.g. the date or the source's own id. Posting the same source + externalId again replaces the record instead of adding one.") },
    { name: "source", type: "enum", values: SOURCES, notes: <>{t("Where the data came from; any capitalisation. Left out:")} <code>Ingest</code>. {t("When two sources have the same day, the more specific one is shown (devices before aggregators).")}</> },
];

const DAILY_ACTIVITY_FIELDS: Field[] = [
    { name: "date", required: true, type: "date", values: <><code>2026-11-02</code></>, notes: t("Your local date. Not more than a day ahead.") },
    { name: "steps", type: "integer", values: t("0 or more") },
    { name: "activeKcal", type: "number", values: t("0 or more") },
    { name: "distanceM", type: "number", values: t("Metres, 0 or more") },
    { name: "floors", type: "integer", values: t("0 or more") },
    { name: "activeMinutes", type: "integer", values: "0–1440", notes: t("Moderate and vigorous together, without light.") },
    { name: "vigorousMinutes", type: "integer", values: "0–1440", notes: t("The vigorous part of activeMinutes.") },
    { name: "lightMinutes", type: "integer", values: "0–1440", notes: t("Not part of activeMinutes. At least one of the metrics is required.") },
];

const SLEEP_FIELDS: Field[] = [
    { name: "start", required: true, type: "date-time", values: <>{t("With offset:")} <code>2026-11-01T23:30:00+01:00</code></> },
    { name: "end", required: true, type: "date-time", values: t("With offset, after start, within 24 h"), notes: t("Its offset decides the date you woke up on, which is the date the night belongs to.") },
    { name: "asleepMin", type: "integer", values: t("0 to the session length"), notes: t("Left out: light + deep + REM, or the session minus awake time.") },
    { name: "awakeMin / lightMin / deepMin / remMin", type: "integer", values: "0–1440" },
    { name: "efficiencyPct", type: "number", values: "0–100" },
    { name: "score", type: "integer", values: "0–100" },
];

const HEART_FIELDS: Field[] = [
    { name: "date", required: true, type: "date", values: <><code>2026-11-02</code></> },
    { name: "restingHr", type: "integer", values: t("bpm, more than 0") },
    { name: "hrvRmssdMs", type: "number", values: t("ms, more than 0"), notes: t("HRV as RMSSD.") },
    { name: "spO2Pct", type: "number", values: "0–100" },
    { name: "respiratoryRate", type: "number", values: t("Breaths/min, more than 0") },
    { name: "skinTempDeltaC", type: "number", values: t("Any"), notes: t("Deviation from your baseline in °C. At least one metric is required.") },
];

const BODY_FIELDS: Field[] = [
    { name: "date", required: true, type: "date", values: <><code>2026-11-02</code></>, notes: t("The body log has one entry per day, so the date is the key (no source or externalId).") },
    { name: "weightKg", required: true, type: "number", values: "20–400" },
    { name: "bodyFatPct", type: "number", values: "3–70", notes: t("Left out: the day keeps the reading it had.") },
];

const FOOD_FIELDS: Field[] = [
    { name: "externalId", required: true, type: "string", notes: t("Your own id for the entry. The same source and externalId update it.") },
    { name: "source", type: "string", values: <><code>Ingest</code> {t("if left out")}</>, notes: t("Shown with the entry, at most 40 characters.") },
    { name: "loggedAt", required: true, type: "date-time", values: <><code>2026-11-02T12:30:00+01:00</code></>, notes: t("With your UTC offset: it decides the day.") },
    { name: "name", required: true, type: "string" },
    { name: "amount", type: "string", values: <><code>2 slices</code></>, notes: t("Only shown.") },
    { name: "kcal, proteinG, carbsG, fatG", required: true, type: "number", notes: t("As eaten, not per 100 g.") },
    { name: "fibreG", type: "number" },
];

const CUSTOM_FIELDS: Field[] = [
    { name: "id", type: "GUID", notes: t("The exercise's id in the file, so workouts can point at it.") },
    { name: "name", required: true, type: "string" },
    { name: "description", type: "string", notes: t("Left out: \"Imported custom exercise\".") },
    { name: "type", required: true, type: "enum", values: "Strength | Cardio | Plyometric" },
    { name: "targetMuscles", type: "string[]" },
];

const SECTIONS: readonly DocsSection[] = [
    ["json", "Backup file (JSON)"],
    ["values", "Allowed values"],
    ["api", "Import workouts"],
    ["ingest", "Push health data"],
    ["mcp", t("AI assistants (MCP)")],
];

/** For scripts: the backup format and the endpoints that take data. The guide for files is `ImportDocsPage`. */
function ApiDocsPage() {
    return (
        <DocsPage title={t("API reference")} subtitle={t("For scripts and other apps")} sections={SECTIONS} back={{ to: "/docs/import", label: t("Import guide") }}>
            <section id="json">
                <SectionHeader title={t("Backup file (JSON)")} />
                <p>
                    {t("A JSON backup is an object with")}{" "}<code>workouts</code>{t(", and optionally")}{" "}<code>templates</code>{" "}{t("and")}{" "}<code>customExercises</code>{t(". Fields marked optional can be left out. Unknown fields (like")}{" "}<code>app</code>, <code>schemaVersion</code>, <code>exportedAt</code>{t(") are ignored.")}
                </p>
                <Code label={t("JSON structure")} text={"{\n  \"workouts\": [ { …workout… } ],\n  \"templates\": [ { …template… } ],\n  \"customExercises\": [ { …exercise… } ]\n}"} />
                <h3>{t("Workout")}</h3>
                <FieldTable fields={WORKOUT_FIELDS} />
                <h3>{t("Exercise (inside a workout)")}</h3>
                <FieldTable fields={EXERCISE_FIELDS} />
                <h3>{t("Set")}</h3>
                <FieldTable fields={SET_FIELDS} />
                <h3>{t("Template")}</h3>
                <FieldTable fields={TEMPLATE_FIELDS} />
                <h3>{t("Custom exercise")}</h3>
                <FieldTable fields={CUSTOM_FIELDS} />
                <h3>{t("Example")}{" "}<span className="docs-actions">
                    <CopyButton text={exampleJsonText()} />
                    <Button size="sm" icon={<Download size={13} />} onClick={() => downloadBlob(exampleBlob("json"), "bloom-import-example.json")}>{t("Download")}</Button>
                </span></h3>
                <Code label={t("JSON example")} text={exampleJsonText()} copy={false} />
            </section>

            <section id="values">
                <SectionHeader title={t("Allowed values")} />
                <div className="docs-enums">
                    <div>
                        <h3>{t("Exercise / set type")}</h3>
                        <ul>
                            <li><code>Strength</code>{" "}{t("reps × weight")}</li>
                            <li><code>Cardio</code>{" "}{t("distance and/or duration, both optional")}</li>
                            <li><code>Plyometric</code>{" "}{t("reps × weight")}</li>
                        </ul>
                    </div>
                    <div>
                        <h3>{t("Set marker")}</h3>
                        <ul>
                            <li><code>null</code>{" "}{t("/ empty: working set")}</li>
                            <li><code>WarmUp</code>{" "}{t("CSV: Warm-up,")}{" "}<code>W</code></li>
                            <li><code>DropSet</code>{" "}{t("CSV: Drop set,")}{" "}<code>D</code></li>
                            <li><code>Failure</code>{" "}{t("CSV: Failure,")}{" "}<code>F</code></li>
                        </ul>
                    </div>
                    <div>
                        <h3>{t("Weight unit")}</h3>
                        <ul><li><code>Kg</code></li><li><code>Lbs</code></li></ul>
                        <h3>{t("Distance unit")}</h3>
                        <ul><li><code>Km</code></li><li><code>Miles</code></li></ul>
                    </div>
                </div>
            </section>

            <section id="api">
                <SectionHeader title={t("Import workouts")} />
                <p>
                    {t("The importer uses one endpoint, which you can also call yourself while signed in. Exercises are referenced by")}{" "}<code>exerciseId</code>
                    {t("(a GUID of an exercise you can see), so look them up with")}{" "}<code>GET /api/exercises</code>{" "}{t("first.")}
                </p>
                <Code label={t("Request")} text={"POST /api/logs/import\nContent-Type: application/json\n\n{\n  \"workouts\": [{\n    \"name\": \"Push\",                       // 1–200 chars\n    \"loggedAt\": \"2026-11-02T18:30:00Z\",   // ISO 8601\n    \"note\": null,\n    \"sourceId\": \"optional-id-for-dedupe\",\n    \"exercises\": [{\n      \"exerciseId\": \"3f2b…\",              // GUID\n      \"order\": 0,\n      \"note\": null,\n      \"gear\": [],\n      \"group\": null,                      // or { \"letter\": \"A\", \"position\": 1 } for a superset\n      \"sets\": [{\n        \"type\": \"Strength\", \"order\": 0,\n        \"reps\": 6, \"weight\": 80, \"weightUnit\": \"Kg\",\n        \"rir\": 2, \"marker\": null\n      }]\n    }]\n  }]\n}"} />
                <Code label={t("Response")} text={"200 OK\n{\n  \"imported\": 1,\n  \"skipped\": 0,\n  \"failures\": [\n    { \"index\": 3, \"name\": \"Run\", \"loggedAt\": \"2026-11-04T07:15:00Z\", \"reason\": \"Reps required for Strength set\" }\n  ]\n}"} />
                <p className="docs-note">
                    <code>duration</code>{" "}{t("is")}{" "}<code>hh:mm:ss</code>; <code>distanceUnit</code>{" "}{t("is")}{" "}<code>Km</code>{" "}{t("or")}{" "}<code>Miles</code>; <code>marker</code>{" "}{t("is")}
                    <code> WarmUp</code>, <code>DropSet</code>, <code>Failure</code>{" "}{t("(or")}{" "}<code>W</code>/<code>D</code>/<code>F</code>{t(") or")}{" "}<code>null</code>{t(". Unlike creating a single log, sets are validated by the domain rather than by ranges, so values the app stores itself (such as 0 kg for bodyweight) are accepted. Failed workouts are listed by their position in the request.")}
                </p>
            </section>

            <section id="ingest">
                <SectionHeader title={t("Push health data")} />
                <p>
                    {t("Scripts, phone shortcuts and bridge apps (Health Connect, Apple Health exports) can push daily activity, sleep, heart metrics and weigh-ins. Make a")}{" "}<b>{t("personal access token")}</b>{" "}{t("with the")}{" "}<code>ingest:write</code>{" "}{t("scope in your profile and send it as a bearer token. That token can push data and nothing else.")}
                </p>
                <div className="docs-table-wrap" tabIndex={0} role="region" aria-label={t("Health data endpoints")}>
                    <table className="docs-table">
                        <thead><tr><th>{t("Endpoint")}</th><th>{t("One record is")}</th></tr></thead>
                        <tbody>
                            <tr><td><code>POST /api/ingest/daily-activity</code></td><td>{t("A day of steps, energy, distance, floors and active minutes")}</td></tr>
                            <tr><td><code>POST /api/ingest/sleep</code></td><td>{t("One sleep (a night or a nap)")}</td></tr>
                            <tr><td><code>POST /api/ingest/heart</code></td><td>{t("A day of resting HR, HRV, SpO₂, breathing and skin temperature")}</td></tr>
                            <tr><td><code>POST /api/ingest/body</code></td><td>{t("A day in the body log (weight, body fat)")}</td></tr>
                            <tr><td><code>POST /api/ingest/food</code></td><td>{t("One thing you ate")}</td></tr>
                        </tbody>
                    </table>
                </div>
                <p>
                    {t("The body is a JSON")}{" "}<b>{t("array")}</b>{" "}{t("of up to")}{" "}<b>{t("1000 records")}</b>{t(". Records are stored on their own: an invalid one is listed in")}{" "}<code>failures</code>{" "}{t("with its position and the reason, and the rest is saved. Sending the same batch again updates the records instead of duplicating them.")}
                </p>
                <Code label={t("Daily activity with curl")} text={"curl -X POST https://your-bloom/api/ingest/daily-activity \\\n  -H \"Authorization: Bearer bloom_pat_…\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '[\n    { \"source\": \"HealthConnect\", \"externalId\": \"2026-11-02\", \"date\": \"2026-11-02\",\n      \"steps\": 9412, \"activeKcal\": 512, \"distanceM\": 7120, \"floors\": 6, \"activeMinutes\": 48 }\n  ]'"} />
                <Code label={t("Sleep with curl")} text={"curl -X POST https://your-bloom/api/ingest/sleep \\\n  -H \"Authorization: Bearer bloom_pat_…\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '[\n    { \"source\": \"Oura\", \"externalId\": \"night-2026-11-02\",\n      \"start\": \"2026-11-01T23:30:00+01:00\", \"end\": \"2026-11-02T07:10:00+01:00\",\n      \"lightMin\": 250, \"deepMin\": 80, \"remMin\": 90, \"awakeMin\": 40, \"score\": 82 }\n  ]'"} />
                <Code label={t("Heart metrics and weight with curl")} text={"curl -X POST https://your-bloom/api/ingest/heart \\\n  -H \"Authorization: Bearer bloom_pat_…\" -H \"Content-Type: application/json\" \\\n  -d '[{ \"source\": \"Garmin\", \"externalId\": \"2026-11-02\", \"date\": \"2026-11-02\", \"restingHr\": 51, \"hrvRmssdMs\": 64.2 }]'\n\ncurl -X POST https://your-bloom/api/ingest/body \\\n  -H \"Authorization: Bearer bloom_pat_…\" -H \"Content-Type: application/json\" \\\n  -d '[{ \"date\": \"2026-11-02\", \"weightKg\": 78.4, \"bodyFatPct\": 17.9 }]'"} />
                <Code label={t("Food with curl")} text={"curl -X POST https://your-bloom/api/ingest/food \\\n  -H \"Authorization: Bearer bloom_pat_…\" -H \"Content-Type: application/json\" \\\n  -d '[{ \"source\": \"Shortcut\", \"externalId\": \"lunch-2026-11-02\", \"loggedAt\": \"2026-11-02T12:30:00+01:00\",\n        \"name\": \"Cheese sandwich\", \"amount\": \"2 slices\", \"kcal\": 420, \"proteinG\": 18, \"carbsG\": 44, \"fatG\": 18 }]'"} />
                <Code label={t("Ingest response")} text={"200 OK\n{\n  \"created\": 499,\n  \"updated\": 0,\n  \"skipped\": 0,\n  \"failures\": [\n    { \"index\": 12, \"externalId\": \"2026-10-21\", \"reason\": \"Steps cannot be negative.\" }\n  ]\n}"} />
                <h3>{t("Every record except body and food")}</h3>
                <FieldTable fields={INGEST_COMMON} />
                <h3>{t("Daily activity")}</h3>
                <FieldTable fields={DAILY_ACTIVITY_FIELDS} />
                <h3>{t("Sleep")}</h3>
                <FieldTable fields={SLEEP_FIELDS} />
                <h3>{t("Heart")}</h3>
                <FieldTable fields={HEART_FIELDS} />
                <h3>{t("Body")}</h3>
                <FieldTable fields={BODY_FIELDS} />
                <h3>{t("Food")}</h3>
                <FieldTable fields={FOOD_FIELDS} />
                <ul>
                    <li><b>401</b>{t(": no token, or it's revoked or expired.")}{" "}<b>403</b>{t(": the token lacks")}{" "}<code>ingest:write</code>.</li>
                    <li><b>400</b>{t(": the body isn't an array, has more than 1000 records, or a field has the wrong type (the whole batch is rejected).")}</li>
                    <li><b>409</b>: <i>{t("Health data")}</i>{" "}{t("is turned off in your preferences; nothing is stored until you turn it back on. (Weigh-ins are always accepted.) Food follows")}{" "}<i>{t("Nutrition")}</i>{" "}{t("instead.")}</li>
                    <li>{t("A weigh-in for a day you logged by hand in Bloom is")}{" "}<b>{t("skipped")}</b>{t(": what you typed wins. The newest day becomes your current weight.")}</li>
                </ul>
            </section>

            <section id="mcp">
                <SectionHeader title={t("AI assistants (MCP)")} />
                <p>
                    {t("Bloom is an MCP server, so an assistant such as Claude can answer questions about your training and health. In your profile, make a")}{" "}
                    <b>{t("personal access token")}</b> {t("with this scope:")} <code>read</code>. {t("Only if the assistant may log for you, also add:")} <code>write</code>
                </p>
                <Code label="Claude Code" text={`claude mcp add --transport http bloom https://your-bloom/api/mcp \\
  --header "Authorization: Bearer bloom_pat_…"`} />
                <p>{t("Claude Desktop: add the configuration below to this file, then restart the app (it needs Node.js):")} <code>claude_desktop_config.json</code></p>
                <Code label={t("Claude Desktop configuration")} text={`{
  "mcpServers": {
    "bloom": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://your-bloom/api/mcp", "--header", "Authorization:\${BLOOM_AUTH}"],
      "env": { "BLOOM_AUTH": "Bearer bloom_pat_…" }
    }
  }
}`} />
                <p className="docs-note">
                    {t("It can read your workouts, exercise history, records, body log, health data, weekly summaries and food. A module you've turned off in your settings is not shared.")}{" "}
                    {t("With this scope it can also log workouts, body weight, workout notes and food; it can't delete anything:")} <code>write</code>{" "}
                    {t("For a server on your own network over plain HTTP, add this to the arguments:")} <code>"--allow-http"</code>
                </p>
            </section>
        </DocsPage>
    );
}

export default ApiDocsPage;
