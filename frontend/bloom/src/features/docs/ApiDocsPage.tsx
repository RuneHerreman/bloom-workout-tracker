import { Download } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import { downloadBlob } from "../export/exportData.ts";
import { exampleBlob, exampleJsonText } from "../export/importData.ts";
import DocsPage, { type DocsSection } from "./DocsPage.tsx";
import { Code, CopyButton, FieldTable, type Field } from "./pieces.tsx";

const WORKOUT_FIELDS: Field[] = [
    { name: "id", type: "string", values: "Up to 100 characters", notes: "Optional. If you already have a workout with this id, or this id came in with an earlier import, it is skipped." },
    { name: "loggedAt", required: true, type: "date-time", values: <>ISO 8601: <code>2026-11-02T18:30:00</code></>, notes: <>Without a zone it is read as your local time; <code>…Z</code> or <code>+01:00</code> is exact.</> },
    { name: "name", required: true, type: "string", values: "1–200 characters" },
    { name: "note", type: "string | null", values: "Up to 2000 characters" },
    { name: "exercises", required: true, type: "array", values: "Exercise objects, in order" },
];

const EXERCISE_FIELDS: Field[] = [
    { name: "exerciseName", required: true, type: "string", notes: "Your name for the exercise; matched by name like in CSV." },
    { name: "exerciseId", type: "GUID", notes: "Optional, never needed. Bloom backups include it; when it exists in your account it's used instead of the name." },
    { name: "exerciseType", type: "enum", values: "Strength | Cardio | Plyometric", notes: "Used when the exercise has to be created." },
    { name: "note", type: "string | null", values: "Up to 2000 characters" },
    { name: "gear", type: "string[]", values: "Names" },
    { name: "group", type: "string | null", values: <><code>"A1"</code>, <code>"A2"</code> …</>, notes: "Superset or circuit: a letter and the position in the group. Bloom backups include it." },
    { name: "gpx", type: "string", notes: "Optional GPX track as XML text." },
    { name: "sets", required: true, type: "array", values: "Set objects, in order" },
];

const SET_FIELDS: Field[] = [
    { name: "type", required: true, type: "enum", values: "Strength | Cardio | Plyometric" },
    { name: "order", type: "integer", values: "0 or more", notes: "Left out: position in the array." },
    { name: "marker", type: "enum | null", values: "WarmUp | DropSet | Failure | null", notes: "null is a normal working set." },
    { name: "reps", type: "integer", values: "1 or more", notes: "Required for Strength and Plyometric." },
    { name: "weight", type: "number", values: "0 or more", notes: "Required for Strength and Plyometric. 0 = bodyweight." },
    { name: "weightUnit", type: "enum", values: "Kg | Lbs" },
    { name: "rir", type: "integer | null", values: "0–10" },
    { name: "distance", type: "number", values: "Greater than 0", notes: "Optional for Cardio." },
    { name: "distanceUnit", type: "enum", values: "Km | Miles" },
    { name: "duration", type: "string", values: "hh:mm:ss", notes: "Optional for Cardio." },
];

const TEMPLATE_FIELDS: Field[] = [
    { name: "name", required: true, type: "string", notes: "A template whose name you already have (ignoring case) is skipped." },
    { name: "exercises[].exerciseName / exerciseId / note / gear / group", type: "as above" },
    { name: "exercises[].sets[]", type: "array", notes: <>Planned sets: <code>type</code>, <code>order</code>, <code>reps</code>, <code>duration</code>, <code>distance</code>, <code>distanceUnit</code>.</> },
];

const SOURCES = "GoogleHealth, HealthConnect, AppleHealth, Garmin, Polar, Oura, Whoop, Fitbit, FileImport, Ingest";

const INGEST_COMMON: Field[] = [
    { name: "externalId", required: true, type: "string", values: "1–200 characters", notes: "Your id for the record, e.g. the date or the source's own id. Posting the same source + externalId again replaces the record instead of adding one." },
    { name: "source", type: "enum", values: SOURCES, notes: <>Where the data came from; any capitalisation. Left out: <code>Ingest</code>. When two sources have the same day, the more specific one is shown (devices before aggregators).</> },
];

const DAILY_ACTIVITY_FIELDS: Field[] = [
    { name: "date", required: true, type: "date", values: <><code>2026-11-02</code></>, notes: "Your local date. Not more than a day ahead." },
    { name: "steps", type: "integer", values: "0 or more" },
    { name: "activeKcal", type: "number", values: "0 or more" },
    { name: "distanceM", type: "number", values: "Metres, 0 or more" },
    { name: "floors", type: "integer", values: "0 or more" },
    { name: "activeMinutes", type: "integer", values: "0–1440", notes: "At least one of the metrics is required." },
];

const SLEEP_FIELDS: Field[] = [
    { name: "start", required: true, type: "date-time", values: <>With offset: <code>2026-11-01T23:30:00+01:00</code></> },
    { name: "end", required: true, type: "date-time", values: "With offset, after start, within 24 h", notes: "Its offset decides the date you woke up on, which is the date the night belongs to." },
    { name: "asleepMin", type: "integer", values: "0 to the session length", notes: "Left out: light + deep + REM, or the session minus awake time." },
    { name: "awakeMin / lightMin / deepMin / remMin", type: "integer", values: "0–1440" },
    { name: "efficiencyPct", type: "number", values: "0–100" },
    { name: "score", type: "integer", values: "0–100" },
];

const HEART_FIELDS: Field[] = [
    { name: "date", required: true, type: "date", values: <><code>2026-11-02</code></> },
    { name: "restingHr", type: "integer", values: "bpm, more than 0" },
    { name: "hrvRmssdMs", type: "number", values: "ms, more than 0", notes: "HRV as RMSSD." },
    { name: "spO2Pct", type: "number", values: "0–100" },
    { name: "respiratoryRate", type: "number", values: "Breaths/min, more than 0" },
    { name: "skinTempDeltaC", type: "number", values: "Any", notes: "Deviation from your baseline in °C. At least one metric is required." },
];

const BODY_FIELDS: Field[] = [
    { name: "date", required: true, type: "date", values: <><code>2026-11-02</code></>, notes: "The body log has one entry per day, so the date is the key (no source or externalId)." },
    { name: "weightKg", required: true, type: "number", values: "20–400" },
    { name: "bodyFatPct", type: "number", values: "3–70", notes: "Left out: the day keeps the reading it had." },
];

const FOOD_FIELDS: Field[] = [
    { name: "externalId", required: true, type: "string", notes: "Your own id for the entry. The same source and externalId update it." },
    { name: "source", type: "string", values: <><code>Ingest</code> if left out</>, notes: "Shown with the entry, at most 40 characters." },
    { name: "loggedAt", required: true, type: "date-time", values: <><code>2026-11-02T12:30:00+01:00</code></>, notes: "With your UTC offset: it decides the day." },
    { name: "name", required: true, type: "string" },
    { name: "amount", type: "string", values: <><code>2 slices</code></>, notes: "Only shown." },
    { name: "kcal, proteinG, carbsG, fatG", required: true, type: "number", notes: "As eaten, not per 100 g." },
    { name: "fibreG", type: "number" },
];

const CUSTOM_FIELDS: Field[] = [
    { name: "id", type: "GUID", notes: "The exercise's id in the file, so workouts can point at it." },
    { name: "name", required: true, type: "string" },
    { name: "description", type: "string", notes: "Left out: \"Imported custom exercise\"." },
    { name: "type", required: true, type: "enum", values: "Strength | Cardio | Plyometric" },
    { name: "targetMuscles", type: "string[]" },
];

const SECTIONS: readonly DocsSection[] = [
    ["json", "Backup file (JSON)"],
    ["values", "Allowed values"],
    ["api", "Import workouts"],
    ["ingest", "Push health data"],
    ["mcp", "AI assistants (MCP)"],
];

/** For scripts: the backup format and the endpoints that take data. The guide for files is `ImportDocsPage`. */
function ApiDocsPage() {
    return (
        <DocsPage title="API reference" subtitle="For scripts and other apps" sections={SECTIONS} back={{ to: "/docs/import", label: "Import guide" }}>
            <section id="json">
                <SectionHeader title="Backup file (JSON)" />
                <p>
                    A JSON backup is an object with <code>workouts</code>, and optionally <code>templates</code> and <code>customExercises</code>. Fields marked
                    optional can be left out. Unknown fields (like <code>app</code>, <code>schemaVersion</code>, <code>exportedAt</code>) are ignored.
                </p>
                <Code label="JSON structure" text={`{
  "workouts": [ { …workout… } ],
  "templates": [ { …template… } ],
  "customExercises": [ { …exercise… } ]
}`} />
                <h3>Workout</h3>
                <FieldTable fields={WORKOUT_FIELDS} />
                <h3>Exercise (inside a workout)</h3>
                <FieldTable fields={EXERCISE_FIELDS} />
                <h3>Set</h3>
                <FieldTable fields={SET_FIELDS} />
                <h3>Template</h3>
                <FieldTable fields={TEMPLATE_FIELDS} />
                <h3>Custom exercise</h3>
                <FieldTable fields={CUSTOM_FIELDS} />
                <h3>Example <span className="docs-actions">
                    <CopyButton text={exampleJsonText()} />
                    <Button size="sm" icon={<Download size={13} />} onClick={() => downloadBlob(exampleBlob("json"), "bloom-import-example.json")}>Download</Button>
                </span></h3>
                <Code label="JSON example" text={exampleJsonText()} copy={false} />
            </section>

            <section id="values">
                <SectionHeader title="Allowed values" />
                <div className="docs-enums">
                    <div>
                        <h3>Exercise / set type</h3>
                        <ul>
                            <li><code>Strength</code> reps × weight</li>
                            <li><code>Cardio</code> distance and/or duration, both optional</li>
                            <li><code>Plyometric</code> reps × weight</li>
                        </ul>
                    </div>
                    <div>
                        <h3>Set marker</h3>
                        <ul>
                            <li><code>null</code> / empty: working set</li>
                            <li><code>WarmUp</code> CSV: Warm-up, <code>W</code></li>
                            <li><code>DropSet</code> CSV: Drop set, <code>D</code></li>
                            <li><code>Failure</code> CSV: Failure, <code>F</code></li>
                        </ul>
                    </div>
                    <div>
                        <h3>Weight unit</h3>
                        <ul><li><code>Kg</code></li><li><code>Lbs</code></li></ul>
                        <h3>Distance unit</h3>
                        <ul><li><code>Km</code></li><li><code>Miles</code></li></ul>
                    </div>
                </div>
            </section>

            <section id="api">
                <SectionHeader title="Import workouts" />
                <p>
                    The importer uses one endpoint, which you can also call yourself while signed in. Exercises are referenced by <code>exerciseId</code>
                    (a GUID of an exercise you can see), so look them up with <code>GET /api/exercises</code> first.
                </p>
                <Code label="Request" text={`POST /api/logs/import
Content-Type: application/json

{
  "workouts": [{
    "name": "Push",                       // 1–200 chars
    "loggedAt": "2026-11-02T18:30:00Z",   // ISO 8601
    "note": null,
    "sourceId": "optional-id-for-dedupe",
    "exercises": [{
      "exerciseId": "3f2b…",              // GUID
      "order": 0,
      "note": null,
      "gear": [],
      "group": null,                      // or { "letter": "A", "position": 1 } for a superset
      "sets": [{
        "type": "Strength", "order": 0,
        "reps": 6, "weight": 80, "weightUnit": "Kg",
        "rir": 2, "marker": null
      }]
    }]
  }]
}`} />
                <Code label="Response" text={`200 OK
{
  "imported": 1,
  "skipped": 0,
  "failures": [
    { "index": 3, "name": "Run", "loggedAt": "2026-11-04T07:15:00Z", "reason": "Reps required for Strength set" }
  ]
}`} />
                <p className="docs-note">
                    <code>duration</code> is <code>hh:mm:ss</code>; <code>distanceUnit</code> is <code>Km</code> or <code>Miles</code>; <code>marker</code> is
                    <code> WarmUp</code>, <code>DropSet</code>, <code>Failure</code> (or <code>W</code>/<code>D</code>/<code>F</code>) or <code>null</code>. Unlike creating a single log,
                    sets are validated by the domain rather than by ranges, so values the app stores itself (such as 0 kg for bodyweight) are accepted. Failed workouts are listed by their position in the request.
                </p>
            </section>

            <section id="ingest">
                <SectionHeader title="Push health data" />
                <p>
                    Scripts, phone shortcuts and bridge apps (Health Connect, Apple Health exports) can push daily activity, sleep, heart metrics and
                    weigh-ins. Make a <b>personal access token</b> with the <code>ingest:write</code> scope in your profile and send it as a bearer token.
                    That token can push data and nothing else.
                </p>
                <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Health data endpoints">
                    <table className="docs-table">
                        <thead><tr><th>Endpoint</th><th>One record is</th></tr></thead>
                        <tbody>
                            <tr><td><code>POST /api/ingest/daily-activity</code></td><td>A day of steps, energy, distance, floors and active minutes</td></tr>
                            <tr><td><code>POST /api/ingest/sleep</code></td><td>One sleep (a night or a nap)</td></tr>
                            <tr><td><code>POST /api/ingest/heart</code></td><td>A day of resting HR, HRV, SpO₂, breathing and skin temperature</td></tr>
                            <tr><td><code>POST /api/ingest/body</code></td><td>A day in the body log (weight, body fat)</td></tr>
                            <tr><td><code>POST /api/ingest/food</code></td><td>One thing you ate</td></tr>
                        </tbody>
                    </table>
                </div>
                <p>
                    The body is a JSON <b>array</b> of up to <b>1000 records</b>. Records are stored on their own: an invalid one is listed in <code>failures</code> with its
                    position and the reason, and the rest is saved. Sending the same batch again updates the records instead of duplicating them.
                </p>
                <Code label="Daily activity with curl" text={`curl -X POST https://your-bloom/api/ingest/daily-activity \\
  -H "Authorization: Bearer bloom_pat_…" \\
  -H "Content-Type: application/json" \\
  -d '[
    { "source": "HealthConnect", "externalId": "2026-11-02", "date": "2026-11-02",
      "steps": 9412, "activeKcal": 512, "distanceM": 7120, "floors": 6, "activeMinutes": 48 }
  ]'`} />
                <Code label="Sleep with curl" text={`curl -X POST https://your-bloom/api/ingest/sleep \\
  -H "Authorization: Bearer bloom_pat_…" \\
  -H "Content-Type: application/json" \\
  -d '[
    { "source": "Oura", "externalId": "night-2026-11-02",
      "start": "2026-11-01T23:30:00+01:00", "end": "2026-11-02T07:10:00+01:00",
      "lightMin": 250, "deepMin": 80, "remMin": 90, "awakeMin": 40, "score": 82 }
  ]'`} />
                <Code label="Heart metrics and weight with curl" text={`curl -X POST https://your-bloom/api/ingest/heart \\
  -H "Authorization: Bearer bloom_pat_…" -H "Content-Type: application/json" \\
  -d '[{ "source": "Garmin", "externalId": "2026-11-02", "date": "2026-11-02", "restingHr": 51, "hrvRmssdMs": 64.2 }]'

curl -X POST https://your-bloom/api/ingest/body \\
  -H "Authorization: Bearer bloom_pat_…" -H "Content-Type: application/json" \\
  -d '[{ "date": "2026-11-02", "weightKg": 78.4, "bodyFatPct": 17.9 }]'`} />
                <Code label="Food with curl" text={`curl -X POST https://your-bloom/api/ingest/food \\
  -H "Authorization: Bearer bloom_pat_…" -H "Content-Type: application/json" \\
  -d '[{ "source": "Shortcut", "externalId": "lunch-2026-11-02", "loggedAt": "2026-11-02T12:30:00+01:00",
        "name": "Cheese sandwich", "amount": "2 slices", "kcal": 420, "proteinG": 18, "carbsG": 44, "fatG": 18 }]'`} />
                <Code label="Ingest response" text={`200 OK
{
  "created": 499,
  "updated": 0,
  "skipped": 0,
  "failures": [
    { "index": 12, "externalId": "2026-10-21", "reason": "Steps cannot be negative." }
  ]
}`} />
                <h3>Every record except body and food</h3>
                <FieldTable fields={INGEST_COMMON} />
                <h3>Daily activity</h3>
                <FieldTable fields={DAILY_ACTIVITY_FIELDS} />
                <h3>Sleep</h3>
                <FieldTable fields={SLEEP_FIELDS} />
                <h3>Heart</h3>
                <FieldTable fields={HEART_FIELDS} />
                <h3>Body</h3>
                <FieldTable fields={BODY_FIELDS} />
                <h3>Food</h3>
                <FieldTable fields={FOOD_FIELDS} />
                <ul>
                    <li><b>401</b>: no token, or it's revoked or expired. <b>403</b>: the token lacks <code>ingest:write</code>.</li>
                    <li><b>400</b>: the body isn't an array, has more than 1000 records, or a field has the wrong type (the whole batch is rejected).</li>
                    <li><b>409</b>: <i>Health data</i> is turned off in your preferences; nothing is stored until you turn it back on. (Weigh-ins are always accepted.) Food follows <i>Nutrition</i> instead.</li>
                    <li>A weigh-in for a day you logged by hand in Bloom is <b>skipped</b>: what you typed wins. The newest day becomes your current weight.</li>
                </ul>
            </section>

            <section id="mcp">
                <SectionHeader title="AI assistants (MCP)" />
                <p>
                    Bloom is an MCP server, so an assistant such as Claude can answer questions about your training and health. Make a
                    <b> personal access token</b> with the <code>read</code> scope in your profile. Add <code>write</code> only if the assistant may log for you.
                </p>
                <Code label="Claude Code" text={`claude mcp add --transport http bloom https://your-bloom/api/mcp \\
  --header "Authorization: Bearer bloom_pat_…"`} />
                <p>Claude Desktop: add this to <code>claude_desktop_config.json</code> (it needs Node.js) and restart the app.</p>
                <Code label="Claude Desktop configuration" text={`{
  "mcpServers": {
    "bloom": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://your-bloom/api/mcp", "--header", "Authorization:\${BLOOM_AUTH}"],
      "env": { "BLOOM_AUTH": "Bearer bloom_pat_…" }
    }
  }
}`} />
                <p className="docs-note">
                    It can read your workouts, exercise history, records, body log, health data, weekly summaries and food. With <code>write</code> it can log workouts, body weight, workout notes and food; it can't delete anything. A module you've turned
                    off in your settings is not shared. Over plain <code>http</code> (a server on your own network), add <code>"--allow-http"</code> to the arguments.
                </p>
            </section>
        </DocsPage>
    );
}

export default ApiDocsPage;
