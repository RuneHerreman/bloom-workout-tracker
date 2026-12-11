/**
 * Quick-log notation: "bench 3x8 80", "squat 100x5, 105x5, 110x3", "deadlift 5/5/3 @140 rir2",
 * "run 5k 25:30", "plank 3x60s". Pure and local: no network, no state.
 *
 * Shape of a line: an exercise name, then notation (everything from the first token that starts
 * with a digit, "@", "rir" or "rpe"). Commas separate sets/groups. Whatever the parser cannot
 * place is reported in `unrecognized` so the UI can point at it.
 */

export type ParsedWeightUnit = "kg" | "lbs";
export type ParsedDistanceUnit = "km" | "miles" | "meters";

export interface ParsedSet {
    reps: number | null;
    weight: number | null;
    /** Set when the text said a unit ("80kg", "175 lb"); otherwise the caller's default applies. */
    weightUnit: ParsedWeightUnit | null;
    distance: number | null;
    distanceUnit: ParsedDistanceUnit | null;
    durationSeconds: number | null;
    rir: number | null;
}

export interface Span { start: number; end: number; text: string }

export interface QuickLogParse {
    /** The exercise name as typed ("bench"); empty when the line starts with notation. */
    name: string;
    sets: ParsedSet[];
    /** Parts of the text that could not be understood, in text order. */
    unrecognized: Span[];
    /** True when there is a name, nothing unrecognized, and the line is not empty. */
    ok: boolean;
}

// ── Quantities ────────────────────────────────────────────────────────────────

type Qty =
    | { kind: "num"; value: number }
    | { kind: "weight"; value: number; unit: ParsedWeightUnit }
    | { kind: "distance"; value: number; unit: ParsedDistanceUnit }
    | { kind: "duration"; value: number /* seconds */ };

const NUM = "\\d+(?:\\.\\d+)?";
const WEIGHT_RE = new RegExp(`^(${NUM})(kg|kgs|lb|lbs)$`, "i");
const DISTANCE_RE = new RegExp(`^(${NUM})(k|km|mi|mile|miles|m|meter|meters|metre|metres)$`, "i");
const CLOCK_RE = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/;
const DURATION_RE = new RegExp(
    `^(?:(${NUM})(?:h|hr|hrs|hour|hours))?(?:(${NUM})(?:m|min|mins|minute|minutes))?(?:(${NUM})(?:s|sec|secs|second|seconds))?$`,
    "i",
);
const NUM_ONLY_RE = new RegExp(`^${NUM}$`);

/** Words that may stand alone after a number ("80 kg", "5 km", "30 min"): glued back on by the tokenizer. */
const UNIT_WORD_RE = /^(kg|kgs|lb|lbs|k|km|mi|mile|miles|m|meter|meters|metre|metres|h|hr|hrs|hour|hours|min|mins|minute|minutes|s|sec|secs|second|seconds)$/i;

function distanceUnit(raw: string): ParsedDistanceUnit {
    const u = raw.toLowerCase();
    if (u === "k" || u === "km") return "km";
    if (u === "mi" || u === "mile" || u === "miles") return "miles";
    return "meters";
}

export function parseQty(text: string): Qty | null {
    let m = WEIGHT_RE.exec(text);
    if (m) return { kind: "weight", value: Number(m[1]), unit: m[2].toLowerCase().startsWith("kg") ? "kg" : "lbs" };
    // "400m" is metres; "1m30s" is a duration (below), so a bare number+m is decided here.
    m = DISTANCE_RE.exec(text);
    if (m) return { kind: "distance", value: Number(m[1]), unit: distanceUnit(m[2]) };
    m = CLOCK_RE.exec(text);
    if (m) {
        return m[3] === undefined
            ? { kind: "duration", value: Number(m[1]) * 60 + Number(m[2]) }
            : { kind: "duration", value: Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) };
    }
    m = DURATION_RE.exec(text);
    if (m && (m[1] || m[2] || m[3])) {
        return { kind: "duration", value: Math.round(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) };
    }
    if (NUM_ONLY_RE.test(text)) return { kind: "num", value: Number(text) };
    return null;
}

// ── Tokens ────────────────────────────────────────────────────────────────────

interface Tok { text: string; start: number; end: number }

const NOTATION_START_RE = /^(?:\d|[+\-−]\d|@|(?:rir|rpe)\d?)/i;

function isNumberish(text: string): boolean {
    return NUM_ONLY_RE.test(text);
}

/** Glues "80 kg", "@ 140", "3 x 8", "rir 2" back into one token. Mutates nothing. */
function mergeTokens(tokens: Tok[], text: string): Tok[] {
    const out: Tok[] = [];
    for (let i = 0; i < tokens.length; i++) {
        let cur = tokens[i];
        const next = tokens[i + 1];
        const join = (last: Tok) => ({ text: text.slice(cur.start, last.end).replace(/\s+/g, ""), start: cur.start, end: last.end });
        if (next && (cur.text === "@" || /^(?:rir|rpe)$/i.test(cur.text)) && isNumberish(next.text)) {
            cur = join(next); i += 1;
        } else if (isNumberish(cur.text) && next && /^[x×*]$/i.test(next.text) && tokens[i + 2] && /^\d/.test(tokens[i + 2].text)) {
            cur = join(tokens[i + 2]); i += 2;
        } else if (isNumberish(cur.text) && next && UNIT_WORD_RE.test(next.text)) {
            cur = join(next); i += 1;
        }
        out.push(cur);
    }
    return out;
}

// ── Facts ─────────────────────────────────────────────────────────────────────

type Fact =
    | { t: "cross"; a: Qty; b: Qty; tok: Tok }
    | { t: "reps"; reps: number[]; tok: Tok }
    | { t: "qty"; q: Qty; tok: Tok }
    | { t: "rir"; value: number; tok: Tok };

const CROSS_RE = /^(.+?)[x×*](.+)$/i;
const REPS_LIST_RE = /^\d+(?:\/\d+)+$/;
const RIR_RE = new RegExp(`^(rir|rpe)(${NUM})$`, "i");

function classify(tok: Tok): Fact | null {
    const text = tok.text;
    const rir = RIR_RE.exec(text);
    if (rir) {
        const v = Number(rir[2]);
        const value = rir[1].toLowerCase() === "rir" ? v : 10 - v;
        return value >= 0 && value <= 10 ? { t: "rir", value, tok } : null;
    }
    if (text.startsWith("@")) {
        const q = parseQty(text.slice(1));
        return q && (q.kind === "num" || q.kind === "weight") ? { t: "qty", q, tok } : null;
    }
    if (REPS_LIST_RE.test(text)) return { t: "reps", reps: text.split("/").map(Number), tok };
    // "+10" / "-20kg": weight added to, or taken off, a bodyweight exercise.
    if (/^[+\-−]/.test(text)) {
        const q = parseQty(text.slice(1));
        if (!q || (q.kind !== "num" && q.kind !== "weight")) return null;
        return { t: "qty", q: text[0] === "+" ? q : { ...q, value: -q.value }, tok };
    }
    const q = parseQty(text);
    if (q) return { t: "qty", q, tok };
    const cross = CROSS_RE.exec(text);
    if (cross) {
        const a = parseQty(cross[1]);
        const b = parseQty(cross[2]);
        if (a && b) return { t: "cross", a, b, tok };
    }
    return null;
}

// ── Composing a group of facts into sets ──────────────────────────────────────

const MAX_SETS = 50;
const MAX_REPS = 999;

function emptySet(): ParsedSet {
    return { reps: null, weight: null, weightUnit: null, distance: null, distanceUnit: null, durationSeconds: null, rir: null };
}

const isCount = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;

function composeGroup(facts: Fact[], inList: boolean): { sets: ParsedSet[]; bad: Tok[] } {
    const bad: Tok[] = [];
    const shared = emptySet();
    let cross: Extract<Fact, { t: "cross" }> | null = null;
    let repsList: number[] | null = null;
    let sawShared = false;
    const taken = { weight: false, distance: false, duration: false, rir: false, num: false };

    for (const f of facts) {
        if (f.t === "cross") {
            if (cross || repsList) bad.push(f.tok); else cross = f;
        } else if (f.t === "reps") {
            if (cross || repsList) bad.push(f.tok); else repsList = f.reps;
        } else if (f.t === "rir") {
            if (taken.rir) bad.push(f.tok); else { shared.rir = f.value; taken.rir = true; sawShared = true; }
        } else {
            const q = f.q;
            if (q.kind === "distance") {
                if (taken.distance) bad.push(f.tok); else { shared.distance = q.value; shared.distanceUnit = q.unit; taken.distance = true; sawShared = true; }
            } else if (q.kind === "duration") {
                if (taken.duration) bad.push(f.tok); else { shared.durationSeconds = q.value; taken.duration = true; sawShared = true; }
            } else {
                // A bare number is a weight; "@" and units say so explicitly.
                if (taken.weight) bad.push(f.tok);
                else {
                    shared.weight = q.value;
                    shared.weightUnit = q.kind === "weight" ? q.unit : null;
                    taken.weight = true; sawShared = true;
                }
            }
        }
    }

    const withShared = (over: Partial<ParsedSet>): ParsedSet => {
        const s = { ...shared };
        for (const [k, v] of Object.entries(over)) if (v !== undefined) (s as Record<string, unknown>)[k] = v;
        return s;
    };

    if (repsList) {
        if (repsList.some(r => !isCount(r, MAX_REPS))) {
            for (const f of facts) if (f.t === "reps") bad.push(f.tok);
            return { sets: [], bad };
        }
        return { sets: repsList.slice(0, MAX_SETS).map(r => withShared({ reps: r })), bad };
    }

    if (cross) {
        const { a, b, tok } = cross;
        const fail = () => ({ sets: [] as ParsedSet[], bad: [...bad, tok] });
        const repeat = (n: number, over: Partial<ParsedSet>) =>
            isCount(n, MAX_SETS) ? { sets: Array.from({ length: n }, () => withShared(over)), bad } : fail();

        if (b.kind === "duration" && a.kind === "num") return taken.duration ? fail() : repeat(a.value, { durationSeconds: b.value });
        if (b.kind === "distance" && a.kind === "num") return taken.distance ? fail() : repeat(a.value, { distance: b.value, distanceUnit: b.unit });
        if (b.kind === "weight" && a.kind === "num") return taken.weight ? fail() : repeat(a.value, { weight: b.value, weightUnit: b.unit });
        if (b.kind === "num" && a.kind === "weight") {
            if (taken.weight || !isCount(b.value, MAX_REPS)) return fail();
            return { sets: [withShared({ weight: a.value, weightUnit: a.unit, reps: b.value })], bad };
        }
        if (a.kind === "num" && b.kind === "num") {
            const setsByReps = () => isCount(a.value, MAX_SETS) && isCount(b.value, MAX_REPS)
                ? repeat(a.value, { reps: b.value }) : fail();
            // "3x8 80": the trailing weight means sets x reps. Alone, "100x5" is weight x reps, "3x8" sets x reps.
            if (taken.weight) return setsByReps();
            if (a.value > 20 || inList) {
                if (!isCount(b.value, MAX_REPS)) return fail();
                return { sets: [withShared({ weight: a.value, reps: b.value })], bad };
            }
            return setsByReps();
        }
        return fail();
    }

    if (!sawShared) return { sets: [], bad };
    return { sets: [shared], bad };
}

// ── Entry point ───────────────────────────────────────────────────────────────

export function parseQuickLog(input: string): QuickLogParse {
    const all: Tok[] = [];
    for (const m of input.matchAll(/,|[^\s,]+/g)) all.push({ text: m[0], start: m.index, end: m.index + m[0].length });

    const firstNotation = all.findIndex(t => t.text !== "," && NOTATION_START_RE.test(t.text));
    const nameToks = (firstNotation === -1 ? all : all.slice(0, firstNotation)).filter(t => t.text !== ",");
    const rest = firstNotation === -1 ? [] : all.slice(firstNotation);

    const name = nameToks.map(t => t.text).join(" ");
    const unrecognized: Span[] = [];
    const flag = (t: Tok) => unrecognized.push({ start: t.start, end: t.end, text: input.slice(t.start, t.end) });

    // Split the notation into comma-separated groups, then glue split tokens ("80 kg") inside each.
    const groups: Tok[][] = [[]];
    for (const t of rest) {
        if (t.text === ",") groups.push([]); else groups[groups.length - 1].push(t);
    }
    const nonEmpty = groups.map(g => mergeTokens(g, input)).filter(g => g.length > 0);

    const sets: ParsedSet[] = [];
    for (const group of nonEmpty) {
        const facts: Fact[] = [];
        for (const tok of group) {
            const f = classify(tok);
            if (f) facts.push(f); else flag(tok);
        }
        const composed = composeGroup(facts, nonEmpty.length > 1);
        sets.push(...composed.sets);
        composed.bad.forEach(flag);
    }

    unrecognized.sort((a, b) => a.start - b.start);
    return { name, sets, unrecognized, ok: name.length > 0 && unrecognized.length === 0 };
}

/** "00:25:30" (the API's duration format) for a number of seconds. */
export function secondsToDuration(total: number): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(Math.round(total % 60))}`;
}
