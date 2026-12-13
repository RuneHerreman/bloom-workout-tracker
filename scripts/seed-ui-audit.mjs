#!/usr/bin/env node
// Seeds the local dev user Frans with data for every UI state the audit walks (docs/ui-audit/).
// Re-runnable: logs and food entries carry fixed client ids, health records fixed external ids, the rest is looked up
// first or upserted. Only ever touches Frans (checked against /users/me before anything is written).
//
//   node scripts/seed-ui-audit.mjs            (API on http://localhost:5080, DB container local-run-bloom-db-1)
//   BLOOM_API=http://localhost:5080 BLOOM_DB_CONTAINER=... node scripts/seed-ui-audit.mjs
//
// Not seeded (client-side only): a draft and an unsynced log live in the browser (localStorage outbox); progress
// photos don't exist yet.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const API = (process.env.BLOOM_API ?? "http://127.0.0.1:5080") + "/api";
const DB = process.env.BLOOM_DB_CONTAINER ?? "local-run-bloom-db-1";
const FRANS = "019d059e-d220-71db-8a1a-ec7569490000";
const EMAIL = "frans.appelmans@gmail.com";
const PASSWORD = "test";

let cookie = "";
async function api(method, path, body) {
    const res = await fetch(API + path, {
        method,
        headers: { "content-type": "application/json", cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie?.() ?? [];
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
}
const sql = (q) => execFileSync("docker", ["exec", "-i", DB, "sh", "-c", 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At'], { input: q }).toString();

/** A stable UUID from a name, so re-runs send the same client ids. */
const uid = (name) => {
    const h = createHash("sha1").update("ui-audit:" + name).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
const day = (offset) => new Date(today.getTime() + offset * 86_400_000);
const iso = (d) => d.toISOString().slice(0, 10);
const at = (offset, hh, mm = 0) => new Date(day(offset).getTime() + (hh * 60 + mm) * 60_000);

// ---------------------------------------------------------------- sign in, check who we are
await api("POST", "/users/login", { email: EMAIL, password: PASSWORD });
const me = await api("GET", "/users/me");
if (me.id !== FRANS) throw new Error(`Signed in as ${me.id}, not Frans: stopping.`);
console.log("Signed in as Frans");

const exercises = await api("GET", "/exercises");
const ex = (name) => {
    const e = exercises.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!e) throw new Error("No exercise " + name);
    return e.id;
};

// ---------------------------------------------------------------- logbook
const S = (reps, weight, extra = {}) => ({ type: "Strength", reps, weight, weightUnit: "Kg", rir: extra.rir ?? 2, marker: extra.marker ?? null });
const sets = (list) => list.map((s, i) => ({ order: i, duration: null, distance: null, distanceUnit: null, ...s }));
const exo = (name, setList, order, extra = {}) => ({ exerciseId: ex(name), order, sets: sets(setList), ...extra });
const C = (minutes, km) => ({ type: "Cardio", duration: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`, distance: km, distanceUnit: "Km", reps: null, weight: null, weightUnit: null, rir: null });

/** A loop of GPX points around Ghent with time, elevation and (optionally) heart rate; `gap` drops HR in the middle. */
function gpx({ start, minutes, km, hr = true, gap = false, sport = "running", lat0 = 51.05, lon0 = 3.72 }) {
    const n = Math.max(60, Math.round(minutes * 6));
    const r = km / (2 * Math.PI) / 111; // radius in degrees for a loop of ~km
    const pts = [];
    for (let i = 0; i <= n; i++) {
        const a = (i / n) * 2 * Math.PI;
        const t = new Date(start.getTime() + (i / n) * minutes * 60_000);
        const lat = lat0 + r * Math.sin(a) + r * 0.15 * Math.sin(5 * a);
        const lon = lon0 + (r * Math.cos(a)) / Math.cos((lat0 * Math.PI) / 180);
        const ele = 12 + 8 * Math.sin(3 * a);
        const bpm = Math.round(120 + 35 * Math.min(1, i / (n * 0.15)) + 8 * Math.sin(i / 9));
        const noHr = !hr || (gap && i > n * 0.4 && i < n * 0.55);
        const ext = noHr ? "" : `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${bpm}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>`;
        pts.push(`<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele><time>${t.toISOString()}</time>${ext}</trkpt>`);
    }
    return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ui-audit" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>${sport}</name><type>${sport}</type><trkseg>${pts.join("")}</trkseg></trk></gpx>`;
}

const longExercises = ["Bench Press", "Incline Bench Press", "Decline Bench Press", "Dumbbell Flye", "Cable Crossover", "Overhead Press",
    "Lateral Raise", "Front Raise", "Arnold Press", "Barbell Row", "Deadlift", "Chin Up", "Face Pull", "Barbell Curl", "Hammer Curl",
    "Dip", "Cable Kickback", "Hip Thrust", "Bulgarian Split Squat", "Hack Squat", "Calf Press", "Hanging Leg Raise", "Cable Crunch"];

const logs = [
    {
        key: "supersets", name: "Push · supersets, warm-ups and drop sets", loggedAt: at(-1, 17, 30), sessionRpe: 8,
        exercises: [
            exo("Bench Press", [S(10, 40, { marker: "W", rir: null }), S(5, 60, { marker: "W", rir: null }), S(6, 90), S(6, 90), S(5, 90, { rir: 1 })], 0),
            exo("Incline Bench Press", [S(10, 60), S(10, 60), S(9, 60)], 1, { group: { letter: "A", position: 1 } }),
            exo("Dumbbell Flye", [S(12, 16), S(12, 16), S(11, 16)], 2, { group: { letter: "A", position: 2 } }),
            exo("Lateral Raise", [S(15, 10), S(15, 10), S(12, 10, { rir: 0 }), S(10, 6, { marker: "D", rir: 0 }), S(8, 4, { marker: "D", rir: 0 })], 3,
                { note: "Drop sets on the last one: 10 → 6 → 4 kg." }),
            exo("Cable Kickback", [S(15, 10), S(15, 10)], 4, { group: { letter: "B", position: 1 } }),
            exo("Dip", [S(12, 0), S(10, 0)], 5, { group: { letter: "B", position: 2 } }),
            exo("Face Pull", [S(15, 20), S(15, 20)], 6, { group: { letter: "B", position: 3 } }),
        ],
    },
    {
        key: "bodyweight", name: "Bodyweight circuit", loggedAt: at(-3, 7, 15),
        exercises: [
            exo("Chin Up", [S(8, 0), S(6, 10), S(5, 10)], 0),
            exo("Dip", [S(10, 0), S(8, 15)], 1),
            exo("Hanging Leg Raise", [S(12, 0), S(10, 0)], 2),
        ],
    },
    {
        key: "long", name: "Full-body marathon session with every machine in the gym and then some accessories at the end", loggedAt: at(-5, 10, 0),
        note: "A long one to see how 20+ exercises and a long name look. ".repeat(4).trim(),
        exercises: longExercises.map((n, i) => exo(n, [S(10, 20 + i * 2), S(10, 20 + i * 2), S(8, 22 + i * 2)], i)),
    },
    {
        key: "huge", name: "Strongman day", loggedAt: at(-8, 11, 0),
        exercises: [exo("Deadlift", [S(100, 9999), S(1, 500, { rir: 0 })], 0, { note: "Huge numbers on purpose." })],
    },
    // Strength logs inside the days Frans' watch recorded (HeartRateDays): one with confirmed set peaks, one without.
    {
        key: "rec-peaks", name: "Upper with recording (peaks confirmed)", loggedAt: at(-4, 18, 0),
        exercises: [exo("Overhead Press", [S(8, 50), S(8, 50), S(7, 50)], 0), exo("Barbell Row", [S(8, 70), S(8, 70), S(8, 70)], 1)],
    },
    {
        key: "rec-open", name: "Lower with recording", loggedAt: at(-2, 18, 0),
        exercises: [exo("Hack Squat", [S(10, 100), S(10, 100), S(8, 110)], 0), exo("Hip Thrust", [S(10, 120), S(10, 120)], 1)],
    },
    // Routes
    { key: "run-hr", name: "Morning run", loggedAt: at(-1, 7, 0), gpx: { minutes: 42, km: 8.2, hr: true, sport: "running" }, exercise: "Outdoor Run" },
    { key: "ride-nohr", name: "Gravel ride without a strap", loggedAt: at(-6, 14, 0), gpx: { minutes: 75, km: 28, hr: false, sport: "cycling", lat0: 51.0, lon0: 3.65 }, exercise: "Gravel Cycling" },
    { key: "hike-gap", name: "Hike with a heart-rate gap", loggedAt: at(-9, 10, 0), gpx: { minutes: 110, km: 9.5, hr: true, gap: true, sport: "hiking", lat0: 50.85, lon0: 4.35 }, exercise: "Hiking" },
    { key: "walks", name: "Three walks, two tracks", loggedAt: at(-5, 9, 0), walks: [
        { minutes: 30, km: 2.6, track: { lat0: 51.05, lon0: 3.72 } }, { minutes: 15, km: 1.1 }, { minutes: 45, km: 3.9, track: { lat0: 51.03, lon0: 3.75 } },
    ] },
    { key: "walk", name: "Evening walk", loggedAt: at(-3, 19, 30), gpx: { minutes: 35, km: 3.1, hr: true, sport: "walking" }, exercise: "Walking" },
];

const existing = await api("GET", "/logs");
const ids = {};
for (const l of logs) {
    let exList = l.exercises;
    if (l.gpx) {
        exList = [{ exerciseId: ex(l.exercise), order: 0, sets: sets([C(l.gpx.minutes, l.gpx.km)]), gpxData: gpx({ start: l.loggedAt, ...l.gpx }) }];
    }
    // Several walks in one log, some with a track: each track is a map in its own exercise card.
    if (l.walks) {
        let start = l.loggedAt.getTime();
        exList = l.walks.map((w, order) => {
            const at = new Date(start);
            start += (w.minutes + 20) * 60_000;
            return { exerciseId: ex("Walking"), order, sets: sets([C(w.minutes, w.km)]), gpxData: w.track ? gpx({ start: at, minutes: w.minutes, km: w.km, sport: "walking", ...w.track }) : null };
        });
    }
    const res = await api("POST", "/logs", {
        name: l.name, exercises: exList, note: l.note ?? null, loggedAt: l.loggedAt.toISOString(),
        sessionRpe: l.sessionRpe ?? null, clientId: uid("log:" + l.key),
    });
    ids[l.key] = res.loggedWorkoutId;
}
console.log(`Logs: ${logs.length} (had ${existing.length} before)`);

// Watch recording for the two strength logs: 1 sample / 10 s over the session, peaks near the end of each set.
function recording(start, minutes) {
    const base = (start.getTime() - Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())) / 1000;
    const offsets = [], bpm = [];
    for (let s = -600; s <= minutes * 60 + 600; s += 10) {
        offsets.push(base + s);
        const inSet = ((s % 240) + 240) % 240;
        bpm.push(Math.round(s < 0 ? 72 : 95 + (inSet < 50 ? inSet * 1.1 : Math.max(0, 55 - (inSet - 50) * 0.4))));
    }
    return { offsets, bpm };
}
for (const key of ["rec-peaks", "rec-open"]) {
    const l = logs.find((x) => x.key === key);
    const { offsets, bpm } = recording(l.loggedAt, 50);
    const d = iso(l.loggedAt);
    const json = JSON.stringify({ Bpm: bpm, OffsetsS: offsets });
    const avg = (bpm.reduce((a, b) => a + b, 0) / bpm.length).toFixed(1);
    // Merge into the day's samples from GoogleHealth if there are some, else store a day of our own.
    sql(`insert into "HeartRateDays" ("Id","UserId","Date","Source","SampleCount","AvgBpm","MinBpm","MaxBpm","CreatedAt","UpdatedAt","Samples")
         values ('${uid("hr:" + d)}','${FRANS}','${d}','Garmin',${bpm.length},${avg},${Math.min(...bpm)},${Math.max(...bpm)},now(),now(),'${json}')
         on conflict ("UserId","Source","Date") do update set "Samples"=excluded."Samples","SampleCount"=excluded."SampleCount","AvgBpm"=excluded."AvgBpm","MinBpm"=excluded."MinBpm","MaxBpm"=excluded."MaxBpm";`);
}
// A recording is the watch activity the workout was merged with (no endpoint attaches one without a source: SQL).
for (const [key, peaks] of [["rec-peaks", true], ["rec-open", false]]) {
    const l = logs.find((x) => x.key === key);
    const p = peaks ? [0, 1].flatMap((e) => [0, 1, 2].map((s) => [e, s, (e * 3 + s) * 240 + 50])) : [];
    const activity = { Kcal: 310, Source: "google-health", ActivityId: "ui-rec-" + key, AvgHeartRate: 112, StartedAtUtc: l.loggedAt.toISOString().replace(".000", ""),
        ElapsedSeconds: 3000, PeakSeconds: p.map((x) => x[2]), PeakSetOrders: p.map((x) => x[1]), PeakExerciseOrders: p.map((x) => x[0]) };
    sql(`update "LoggedWorkouts" set "Activity"='${JSON.stringify(activity)}' where "Id"='${ids[key]}' and "UserId"='${FRANS}';`);
}

// Templates and a program
const templates = await api("GET", "/templates");
async function template(name, exList) {
    const found = templates.find((t) => t.name === name);
    const body = { name, exercises: exList.map((e) => ({ ...e, sets: e.sets.map((s) => ({ type: s.type, order: s.order, reps: s.reps, duration: null, distance: null, distanceUnit: null })) })) };
    if (found) return found.id;
    return (await api("POST", "/templates", body)).workoutTemplateId ?? (await api("GET", "/templates")).find((t) => t.name === name).id;
}
const tPush = await template("Push day with supersets and a deliberately long template name to test wrapping", logs[0].exercises);
const tLong = await template("Everything (23 exercises)", logs[2].exercises);
const tLower = await template("Lower", logs[5].exercises);
const programs = (await api("GET", "/programs")).programs;
const programBody = {
    name: "UI audit block",
    days: [{ weekday: "Monday", templateId: tPush }, { weekday: "Wednesday", templateId: tLower }, { weekday: "Friday", templateId: tLong }],
    weeks: [{ rir: 3, repsDelta: 0, setDelta: 0, deload: false }, { rir: 2, repsDelta: -1, setDelta: 0, deload: false }, { rir: 1, repsDelta: -2, setDelta: 1, deload: false }, { rir: 4, repsDelta: 0, setDelta: 0, deload: true }],
};
const auditBlock = programs.find((p) => p.name === "UI audit block");
const prog = (await api(auditBlock ? "PUT" : "POST", auditBlock ? `/programs/${auditBlock.id}` : "/programs", programBody)).program;
await api("PUT", `/programs/${prog.id}/start`, { startDate: iso(day(-10)), repeats: false }).catch((e) => console.warn("Program start:", e.message));
// A second program that isn't running, for the list.
if (!programs.some((p) => p.name === "Strength peak")) {
    await api("POST", "/programs", {
        name: "Strength peak",
        days: [{ weekday: "Tuesday", templateId: tLower }, { weekday: "Saturday", templateId: tPush }],
        weeks: [{ rir: 1, repsDelta: -3, setDelta: -1, deload: false }, { rir: 0, repsDelta: -4, setDelta: -1, deload: false }, { rir: 4, repsDelta: 0, setDelta: 0, deload: true }],
    });
}
console.log("Templates and program");

// ---------------------------------------------------------------- inbox (no endpoint creates items: SQL, reset to pending)
const overlap = logs.find((l) => l.key === "rec-open").loggedAt;
const inbox = [
    ["strava", "ui-run-route", "Lunch Run", "Outdoor Run", "running", at(0, 11, 30), 2460, 8100, 152, 610, true],
    ["strava", "ui-ride-nohr", "Commute ride", "Road Cycling", "cycling", at(-1, 8, 10), 1500, 7400, null, 190, true],
    ["google-health", "ui-gh-overlap", "Strength training", "Weight Training", "strength", new Date(overlap.getTime() + 5 * 60_000), 2700, 0, 118, 280, false],
    ["google-health", "ui-gh-yoga", "Yoga with a very long name that came from the watch exactly as typed", "Yoga", "other", at(-2, 7, 0), 1800, 0, 88, 95, false],
];
sql(inbox.map(([src, aid, name, exe, cat, start, secs, m, hr, kcal, track]) =>
    `insert into "InboxActivities" ("Id","UserId","Source","ActivityId","Name","Exercise","Category","StartedAt","ElapsedSeconds","MovingSeconds","DistanceMeters","AvgHeartRate","Kcal","Status","LoggedWorkoutId","CreatedAt","HasTrack")
     values ('${uid("inbox:" + aid)}','${FRANS}','${src}','${aid}','${name}','${exe}','${cat}','${start.toISOString()}',${secs},${secs},${m},${hr ?? "null"},${kcal},'Pending',null,now(),${track})
     on conflict ("UserId","Source","ActivityId") do update set "Status"='Pending',"LoggedWorkoutId"=null,"StartedAt"=excluded."StartedAt","Exercise"=excluded."Exercise";`).join("\n"));
console.log("Inbox: 4 pending (route, no heart rate, overlap, long name)");

// ---------------------------------------------------------------- food
const foods = await api("GET", "/food/foods");
const foodList = Array.isArray(foods) ? foods : foods.items ?? foods.foods ?? [];
async function food(name, per100, extra = {}) {
    const f = foodList.find((x) => x.name === name);
    if (f) return f.id;
    const created = await api("POST", "/food/foods", { name, brand: extra.brand ?? null, per100G: per100, servings: extra.servings ?? [], barcodes: extra.barcodes ?? null });
    return created.food?.id ?? created.id;
}
/** EAN-13 with its check digit. */
const ean = (d12) => d12 + ((10 - ([...d12].reduce((t, c, i) => t + +c * (i % 2 ? 3 : 1), 0) % 10)) % 10);
const N = (kcal, p, c, f, fibre = null, other = null) => ({ kcal, proteinG: p, carbsG: c, fatG: f, fibreG: fibre, other });
const oats = await food("Rolled oats", N(372, 13.5, 58.7, 7, 10, { "iron": 4.3, "magnesium": 138 }), { servings: [{ name: "bowl", grams: 60 }] });
const yoghurt = await food("Greek yoghurt 2%", N(73, 10, 3.6, 2, 0, { "calcium": 110 }), { brand: "Ekoland", servings: [{ name: "pot", grams: 150 }], barcodes: [ean("540014100001")] });
const chicken = await food("Chicken breast", N(120, 23, 0, 2.6));
const rice = await food("Basmati rice, cooked", N(130, 2.7, 28, 0.3, 0.4));
const broccoli = await food("Broccoli", N(34, 2.8, 7, 0.4, 2.6, { "vitamin_c": 89 }));
const choc = await food("Dark chocolate 85% with a very long product name from the barcode database", N(600, 10, 20, 50, 12), { brand: "Côte d'Or", barcodes: [ean("541004100120")] });
const recipes = foodList.filter((f) => f.recipe);
if (!foodList.some((f) => f.name === "Chicken rice bowl")) {
    await api("POST", "/food/recipes", { name: "Chicken rice bowl", ingredients: [{ foodId: chicken, grams: 200 }, { foodId: rice, grams: 250 }, { foodId: broccoli, grams: 150 }], servings: 2 });
}
void recipes;
const entry = async (offset, key, body) => api("POST", `/food/days/${iso(day(offset))}/entries`, { clientId: uid(`food:${offset}:${key}`), loggedAt: at(offset, body.h ?? 12).toISOString(), ...body, h: undefined });
// today: a normal day so far; yesterday: empty; -2: over target; -3: incomplete; -4..-30 normal-ish days for the trend.
const normal = async (o) => {
    await entry(o, "oats", { foodId: oats, grams: 60, h: 7 });
    await entry(o, "yog", { foodId: yoghurt, servingName: "pot", servingCount: 1, grams: 150, h: 7 });
    await entry(o, "chicken", { foodId: chicken, grams: 180, h: 12 });
    await entry(o, "rice", { foodId: rice, grams: 250, h: 12 });
    await entry(o, "broc", { foodId: broccoli, grams: 200, h: 19 });
    await entry(o, "dinner", { name: "Pasta bolognese (quick add)", nutrients: N(720, 38, 85, 22), h: 19 });
};
await normal(0);
await normal(-2);
await entry(-2, "choc", { foodId: choc, grams: 300, h: 21 });
await entry(-2, "pizza", { name: "Pizza", nutrients: N(1800, 70, 200, 75), h: 22 });
await entry(-2, "huge", { name: "Huge numbers test", nutrients: N(9999, 999, 999, 999), h: 23 });
await entry(-3, "oats", { foodId: oats, grams: 60, h: 7 });
await api("PUT", `/food/days/${iso(day(-3))}/status`, { status: "Incomplete" });
for (let o = -4; o >= -30; o--) await normal(o);
await api("PUT", "/food/nutrient-targets", { nutrients: [{ key: "fibre", min: 30 }, { key: "sodium", max: 2300 }, { key: "vitamin_c", min: 90 }] })
    .catch((e) => console.warn("Nutrient targets:", e.message));
console.log("Food: today, empty yesterday, over target, incomplete, a month of history");

// ---------------------------------------------------------------- health (ingest is idempotent on source + external id)
const days = (from, to, f) => { const out = []; for (let o = from; o <= to; o++) { const r = f(o); if (r) out.push(r); } return out; };
const wave = (o, p, a) => Math.sin((o / p) * 2 * Math.PI) * a;
const chunk = async (path, recs) => { for (let i = 0; i < recs.length; i += 1000) await api("POST", path, recs.slice(i, i + 1000)); };
// Steps for 2.5 years (Garmin), with a few missing days.
await chunk("/ingest/daily-activity", days(-900, 0, (o) => o % 17 === 0 ? null : ({
    date: iso(day(o)), source: "Garmin", externalId: "ui-steps-" + iso(day(o)),
    steps: Math.round(8500 + wave(o, 7, 2500) + wave(o, 90, 1500) + ((o * 7919) % 3000)), activeKcal: 450 + wave(o, 7, 120), distanceM: 6500 + wave(o, 7, 2000), floors: 8, activeMinutes: 45,
})));
// HRV and resting HR: only the last 10 days, so readiness shows a baseline that is still building.
await chunk("/ingest/heart", days(-9, 0, (o) => ({ date: iso(day(o)), source: "Garmin", externalId: "ui-heart-" + iso(day(o)), restingHr: 52 + (o % 3), hrvRmssdMs: 58 + wave(o, 5, 6) })));
// Sleep for 2 years with stage totals and no timeline (Frans' last month from Google Health has timelines).
await chunk("/ingest/sleep", days(-730, -40, (o) => {
    const end = at(o, 6, 30 + (o % 40));
    const start = new Date(end.getTime() - (440 + wave(o, 7, 40)) * 60_000);
    return { start: start.toISOString(), end: end.toISOString(), source: "Garmin", externalId: "ui-sleep-" + iso(day(o)), awakeMin: 25, lightMin: 230, deepMin: 75, remMin: 95, score: 78 };
}));
// Weight and body fat over 2.5 years: a cut, a bulk, a cut (days logged by hand win).
await chunk("/ingest/body", days(-900, 0, (o) => (o % 3 !== 0 ? null : {
    date: iso(day(o)), weightKg: +(80 + wave(o, 600, 4) + wave(o, 9, 0.4)).toFixed(1), bodyFatPct: o % 9 === 0 ? +(18 + wave(o, 600, 3)).toFixed(1) : null,
})));
console.log("Health: steps, HRV/RHR (10 days), sleep totals 2 y, weight + body fat 2.5 y");

// ---------------------------------------------------------------- goals: active, reached, missed
const goals = (await api("GET", `/goals?today=${iso(today)}`)).goals;
// The API only takes today as the start; backdate the start (and the missed one's deadline) afterwards.
const goal = async (b, startOffset, deadlineOffset = null) => {
    if (!goals.some((g) => g.kind === b.kind && Number(g.target) === b.target))
        {
        // A goal already reached can't be created: create it out of reach, then lower it.
        const body = { ...b, today: iso(today), deadline: deadlineOffset === null ? null : iso(day(1)) };
        try { await api("POST", "/goals", body); } catch {
            const out = await api("POST", "/goals", { ...body, target: b.target * 2 });
            sql(`update "Goals" set "Target_Value"=${b.target} where "Id"='${out.id ?? out.goal?.id}' and "UserId"='${FRANS}';`);
        }
    }
    sql(`update "Goals" set "StartDate"='${iso(day(startOffset))}'${deadlineOffset === null ? "" : `,"Deadline"='${iso(day(deadlineOffset))}'`}
         where "UserId"='${FRANS}' and "Target_Kind"='${b.kind}' and "Target_Value"=${b.target};`);
};
await goal({ kind: "Lift", target: 60, exerciseId: ex("Bench Press"), reps: 1 }, -200); // reached
await goal({ kind: "BodyWeight", target: 70 }, -200, -30); // missed
await goal({ kind: "Frequency", target: 3, periods: 8 }, -14); // active
console.log("Goals");

// ---------------------------------------------------------------- connections: Strava connected (dummy tokens, never valid)
sql(`insert into "ActivitySourceConnections" ("Id","UserId","ExternalAccountId","AccessToken","RefreshToken","ExpiresAt","AccountName","ConnectedAt","Source","InboxMode","InboxCategoryRules")
     values ('${uid("conn:strava")}','${FRANS}','ui-audit-strava','ui-audit-not-a-token','ui-audit-not-a-token','2099-01-01','Frans Appelmans',now(),'strava','Inbox','')
     on conflict ("UserId","Source") do nothing;`);
console.log("Connections: Strava connected (dummy), Google Health disconnected");
console.log("Done.");
