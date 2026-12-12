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
function mergeTokens(tokens: Tok[]): Tok[] {
    const out: Tok[] = [];
    for (let i = 0; i < tokens.length; i++) {
        let cur = tokens[i];
        const next = tokens[i + 1];
        // Glue the (possibly rewritten) token texts; the span still covers what was typed.
        const join = (count: number) => ({ text: tokens.slice(i, i + count + 1).map(t => t.text).join(""), start: cur.start, end: tokens[i + count].end });
        if (next && (cur.text === "@" || /^(?:rir|rpe)$/i.test(cur.text)) && isNumberish(next.text)) {
            cur = join(1); i += 1;
        } else if (isNumberish(cur.text) && next && /^(?:kgs?|lbs?)$/i.test(next.text) && tokens[i + 2] && /^[x×*]$/i.test(tokens[i + 2].text) && tokens[i + 3] && /^\d/.test(tokens[i + 3].text)) {
            cur = join(3); i += 3;   // "82.5 kg x 8"
        } else if (/^\d+(?:\.\d+)?(?:kgs?|lbs?)?$/i.test(cur.text) && next && /^[x×*]$/i.test(next.text) && tokens[i + 2] && /^\d/.test(tokens[i + 2].text)) {
            // "3 x 8", and "3 x 1 minute" with its unit.
            const unit = tokens[i + 3] && isNumberish(tokens[i + 2].text) && UNIT_WORD_RE.test(tokens[i + 3].text);
            cur = join(unit ? 3 : 2); i += unit ? 3 : 2;
        } else if (/^\d+(?:\.\d+)?[x×*]$/i.test(cur.text) && next && /^\d/.test(next.text)) {
            cur = join(1); i += 1;   // "3x 8"
        } else if (isNumberish(cur.text) && next && /^[x×*]\d/i.test(next.text)) {
            cur = join(1); i += 1;   // "3 x8"
        } else if (isNumberish(cur.text) && next && UNIT_WORD_RE.test(next.text)) {
            cur = join(1); i += 1;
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
    | { t: "rir"; value: number; tok: Tok }
    /** "3 sets" / "8 reps": a count on its own, from the spoken forms ("3 sets of 8", "80 kg for 8"). */
    | { t: "count"; what: "sets" | "reps"; n: number; tok: Tok };

const COUNT_RE = /^(\d+)(sets|reps)$/;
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
    const count = COUNT_RE.exec(text);
    if (count) return { t: "count", what: count[2] as "sets" | "reps", n: Number(count[1]), tok };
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
    const counts: { sets: number | null; reps: number | null } = { sets: null, reps: null };
    // "3x8 60 80 40": one weight per set, when there are exactly as many weights as sets.
    const extraWeights: { q: Extract<Qty, { kind: "num" | "weight" }>; tok: Tok }[] = [];

    for (const f of facts) {
        if (f.t === "count") {
            if (counts[f.what] !== null) bad.push(f.tok); else counts[f.what] = f.n;
        } else if (f.t === "cross") {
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
                if (taken.weight) extraWeights.push({ q, tok: f.tok });
                else {
                    shared.weight = q.value;
                    shared.weightUnit = q.kind === "weight" ? q.unit : null;
                    taken.weight = true; sawShared = true;
                }
            }
        }
    }

    const expectedSets = repsList ? repsList.length : cross && cross.a.kind === "num" && cross.b.kind === "num" ? cross.a.value : counts.sets;
    const weightList = extraWeights.length > 0 && expectedSets === extraWeights.length + 1
        ? [{ value: shared.weight, unit: shared.weightUnit }, ...extraWeights.map(e => ({ value: e.q.value, unit: e.q.kind === "weight" ? e.q.unit : null }))]
        : null;
    if (!weightList) extraWeights.forEach(e => bad.push(e.tok));

    const withShared = (over: Partial<ParsedSet>): ParsedSet => {
        const s = { ...shared };
        for (const [k, v] of Object.entries(over)) if (v !== undefined) (s as Record<string, unknown>)[k] = v;
        return s;
    };

    if (counts.sets !== null || counts.reps !== null) {
        const countTok = () => facts.filter(f => f.t === "count").map(f => f.tok);
        if (cross || repsList || (counts.sets !== null && counts.reps === null)) return { sets: [], bad: [...bad, ...countTok()] };
        const n = counts.sets ?? 1;
        if (!isCount(n, MAX_SETS) || (counts.reps !== null && !isCount(counts.reps, MAX_REPS))) return { sets: [], bad: [...bad, ...countTok()] };
        return { sets: Array.from({ length: n }, (_, k) => withShared({ reps: counts.reps, ...(weightList ? { weight: weightList[k].value, weightUnit: weightList[k].unit } : {}) })), bad };
    }

    if (repsList) {
        if (repsList.some(r => !isCount(r, MAX_REPS))) {
            for (const f of facts) if (f.t === "reps") bad.push(f.tok);
            return { sets: [], bad };
        }
        return { sets: repsList.slice(0, MAX_SETS).map((r, k) => withShared({ reps: r, ...(weightList ? { weight: weightList[k].value, weightUnit: weightList[k].unit } : {}) })), bad };
    }

    if (cross) {
        const { a, b, tok } = cross;
        const fail = () => ({ sets: [] as ParsedSet[], bad: [...bad, tok] });
        const repeat = (n: number, over: Partial<ParsedSet>) =>
            isCount(n, MAX_SETS) ? { sets: Array.from({ length: n }, () => withShared(over)), bad } : fail();

        if (b.kind === "duration" && a.kind === "num") return taken.duration ? fail() : repeat(a.value, { durationSeconds: b.value });
        if (b.kind === "distance" && a.kind === "num") return taken.distance ? fail() : repeat(a.value, { distance: b.value, distanceUnit: b.unit });
        // "8 x 80kg": 8 reps at 80 kg (sets of a weight without reps mean nothing for lifting).
        if (b.kind === "weight" && a.kind === "num") {
            if (taken.weight || !isCount(a.value, MAX_REPS)) return fail();
            return { sets: [withShared({ reps: a.value, weight: b.value, weightUnit: b.unit })], bad };
        }
        if (b.kind === "num" && a.kind === "weight") {
            if (taken.weight || !isCount(b.value, MAX_REPS)) return fail();
            return { sets: [withShared({ weight: a.value, weightUnit: a.unit, reps: b.value })], bad };
        }
        if (a.kind === "num" && b.kind === "num") {
            const setsByReps = () => isCount(a.value, MAX_SETS) && isCount(b.value, MAX_REPS)
                ? repeat(a.value, { reps: b.value }) : fail();
            // "3x8 80": the trailing weight means sets x reps. Alone, "100x5" is weight x reps, "3x8" sets x reps.
            if (weightList && isCount(a.value, MAX_SETS) && isCount(b.value, MAX_REPS)) {
                return { sets: weightList.map(w => withShared({ reps: b.value, weight: w.value, weightUnit: w.unit })), bad };
            }
            if (taken.weight) return setsByReps();
            // "8x80": nobody does 80 reps, so it is 8 reps of 80 (the smaller number first, the bigger a weight).
            if (a.value <= 10 && !inList && b.value > 30) {
                if (!isCount(a.value, MAX_REPS)) return fail();
                return { sets: [withShared({ reps: a.value, weight: b.value })], bad };
            }
            if (a.value > 10 || inList) {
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

// ── Spoken forms: number words, filler words, unit names ──────────────────────

const ONES: Record<string, number> = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const TEENS: Record<string, number> = {
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
    twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** "one hundred twenty five" at `i`: its value and how many tokens it spans ("ninety-two" is one token). */
function numberRun(toks: readonly Tok[], i: number): { value: number; len: number } | null {
    let state: "start" | "ones" | "teen" | "tens" | "hundred" | "units" = "start";
    let hundreds = 0, rest = 0, len = 0, firstOnes = false;
    outer: for (let k = i; k < toks.length; k++) {
        const words = toks[k].text.toLowerCase().split("-");
        for (const w of words) {
            if (w in ONES && (state === "start" || state === "tens" || state === "hundred")) {
                firstOnes = state === "start";
                rest += ONES[w]; state = state === "start" ? "ones" : "units";
            } else if (w in TEENS && (state === "start" || state === "hundred")) {
                rest += TEENS[w]; state = "teen";
            } else if (w in TENS && (state === "start" || state === "hundred")) {
                rest += TENS[w]; state = "tens";
            } else if (w === "hundred" && state === "ones" && firstOnes && hundreds === 0 && rest >= 1) {
                hundreds = rest; rest = 0; state = "hundred";
            } else {
                // Not part of the number: the token that broke it (and, within a hyphenated token, the whole token) is out.
                if (words.length > 1 && w !== words[0]) return null;
                break outer;
            }
        }
        len++;
    }
    if (len === 0) return null;
    const value = hundreds * 100 + rest;
    // "eighty two point five": digits after the point, one word each.
    if (toks[i + len]?.text.toLowerCase() === "point") {
        let k = i + len + 1, digits = "";
        while (toks[k] && toks[k].text.toLowerCase() in ONES) { digits += ONES[toks[k].text.toLowerCase()]; k++; }
        if (digits) return { value: Number(`${value}.${digits}`), len: k - i };
    }
    return { value, len };
}

/** Words that may stand next to a number in notation; a number word beside one of them is a number, not a name. */
const CONNECTOR_RE = /^(?:sets?|reps?|x|by|times?|×|\*|for|at|of|with|in|reserve|rir|rpe|@|kg|kgs|kilos?|kilograms?|lbs?|pounds?|k|km|kilomet(?:er|re)s?|mi|miles?|m|meters?|metres?|h|hr|hrs|hours?|mins?|minutes?|secs?|seconds?|s)$/i;
const FILLER_RE = /^(?:at|with|of|for|by|in|and)$/i;
const isConnector = (t: Tok | undefined) => !!t && (t.text === "," || CONNECTOR_RE.test(t.text));
const isNum = (t: Tok | undefined) => !!t && isNumberish(t.text);

/** "three" -> "3" wherever it reads as a number, keeping the span of the words it replaces. */
function numberWordsToDigits(toks: Tok[]): Tok[] {
    const out: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
        const run = toks[i].text === "," ? null : numberRun(toks, i);
        if (run) {
            const next = toks[i + run.len];
            const prev = out.at(-1);
            if (!next || isConnector(next) || (prev && (isConnector(prev) || isNum(prev)))) {
                out.push({ text: String(run.value), start: toks[i].start, end: toks[i + run.len - 1].end });
                i += run.len - 1;
                continue;
            }
        }
        out.push(toks[i]);
    }
    return out;
}

const UNIT_ALIASES: [RegExp, string][] = [
    [/^(?:kilos?|kilograms?)$/i, "kg"],
    [/^pounds?$/i, "lbs"],
    [/^kilomet(?:er|re)s?$/i, "km"],
];

/**
 * Rewrites the spoken forms of the notation into the compact ones the rest of the parser knows:
 * "3 sets of 8 at 80" -> 3sets 8reps 80, "80 kilos for 8" -> 80 kg 8reps, "2 in reserve" -> rir2, "by"/"times" -> x.
 * Every token keeps its span in the original text, so unrecognized parts still point at what was typed.
 */
function normalizeNotation(toks: Tok[]): Tok[] {
    const out: Tok[] = [];
    const lower = (t: Tok | undefined) => t?.text.toLowerCase();
    const span = (a: Tok, b: Tok, text: string): Tok => ({ text, start: a.start, end: b.end });
    for (let i = 0; i < toks.length; i++) {
        const cur = toks[i], next = toks[i + 1], next2 = toks[i + 2], next3 = toks[i + 3];
        const prev = out.at(-1);
        const word = lower(cur);
        const triple = /^(\d+)[x×*](\d+)[x×*](\d+(?:\.\d+)?(?:kgs?|lbs?)?)$/i.exec(cur.text);
        const isX = (t: Tok | undefined) => !!t && /^(?:x|×|\*|by)$/i.test(t.text);
        const at = /^(\d+[x×*]\d+)@(.+)$/i.exec(cur.text);
        if (at) {
            out.push({ ...cur, text: at[1] }, { ...cur, text: `@${at[2]}` });
        } else if (triple) {
            // "3x8x80": sets x reps x weight, read as "3x8" and "80".
            out.push({ ...cur, text: `${triple[1]}x${triple[2]}` }, { ...cur, text: triple[3] });
        } else if (isNum(cur) && isX(next) && isNum(next2) && isX(next3) && toks[i + 4] && /^\d+(?:\.\d+)?(?:kgs?|lbs?)?$/i.test(toks[i + 4].text)) {
            out.push(span(cur, next2, `${cur.text}x${next2.text}`), toks[i + 4]);
            i += 4;
        } else if (isNum(cur) && /^sets?$/.test(lower(next) ?? "")) {
            out.push(span(cur, next, `${cur.text}sets`));
            i += 1;
            // `i` now points at "sets"; the tokens after it are "of", the number and what follows.
            const unit = toks[i + 3];
            if (lower(next2) === "of" && isNum(next3) && unit && UNIT_WORD_RE.test(unit.text) && !/^reps?$/i.test(unit.text)) {
                // "2 sets of 45 seconds": the second number carries a unit, so it is not a rep count.
                out.pop();
                out.push(span(cur, unit, `${cur.text}x${next3.text}${unit.text}`));
                i += 3;
            } else if (lower(next2) === "of" && isNum(next3)) {
                const withReps = /^reps?$/.test(lower(unit) ?? "");
                out.push(span(next2, withReps ? unit : next3, `${next3.text}reps`));
                i += withReps ? 3 : 2;
            }
        } else if (isNum(cur) && /^reps?$/.test(lower(next) ?? "") && lower(next2) === "in" && lower(next3) === "reserve") {
            out.push(span(cur, next3, `rir${cur.text}`));
            i += 3;
        } else if (isNum(cur) && /^reps?$/.test(lower(next) ?? "")) {
            out.push(span(cur, next, `${cur.text}reps`));
            i += 1;
        } else if (isNum(cur) && lower(next) === "in" && lower(next2) === "reserve") {
            out.push(span(cur, next2, `rir${cur.text}`));
            i += 2;
        } else if (isNum(cur) && lower(next) === "rir" && !isNum(next2) && !(prev && /^(?:rir|rpe)$/i.test(prev.text))) {
            out.push(span(cur, next, `rir${cur.text}`));   // "1 rir"
            i += 1;
        } else if (isNum(cur) && lower(next) === "at" && isNum(next2) && !(prev && /^(?:x|×|\*)$/i.test(prev.text))) {
            // "8 at 80": 8 reps at 80.
            out.push(span(cur, cur, `${cur.text}reps`), next2);
            i += 2;
        } else if (word === "for" && isNum(next)) {
            // "for 8" / "for 8 reps" are reps; "for 30 min" is a duration, so the "for" is just dropped.
            if (/^sets?$/.test(lower(next2) ?? "")) { /* "for 3 sets": drop "for" */ }
            else if (/^reps?$/.test(lower(next2) ?? "")) { out.push(span(next, next2, `${next.text}reps`)); i += 2; }
            else if (next2 && UNIT_WORD_RE.test(next2.text)) { /* drop "for" */ }
            else { out.push(span(next, next, `${next.text}reps`)); i += 1; }
        } else if (word && /^(?:by|times?)$/.test(word) && isNum(prev) && isNum(next)) {
            out.push({ ...cur, text: "x" });
        } else if (word && FILLER_RE.test(word)) {
            // dropped: "at 80", "with 2 in reserve", "of"
        } else if (prev && isNum(prev) && word) {
            const alias = UNIT_ALIASES.find(([re]) => re.test(word));
            out.push(alias ? { ...cur, text: alias[1] } : cur);
        } else {
            out.push(cur);
        }
    }
    return out;
}

// ── Entry points ──────────────────────────────────────────────────────────────

/** "plus 10 kilos" -> "+10kg", "minus 20" -> "-20": weight added to or taken off a bodyweight exercise. */
function signWords(toks: Tok[]): Tok[] {
    const out: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
        const cur = toks[i], next = toks[i + 1];
        if (/^(?:plus|minus)$/i.test(cur.text) && next && /^\d+(?:\.\d+)?(?:kgs?|lbs?)?$/i.test(next.text)) {
            const unit = toks[i + 2];
            const alias = unit && !/[a-z]/i.test(next.text) ? UNIT_ALIASES.find(([re]) => re.test(unit.text))?.[1] ?? (/^(?:kgs?|lbs?)$/i.test(unit.text) ? unit.text : null) : null;
            const sign = cur.text.toLowerCase() === "plus" ? "+" : "-";
            out.push({ text: `${sign}${next.text}${alias ?? ""}`, start: cur.start, end: alias ? unit.end : next.end });
            i += alias ? 2 : 1;
        } else out.push(cur);
    }
    return out;
}

const CROSSLIKE_RE = /^\d+(?:\.\d+)?(?:kgs?|lbs?)?[x×*]\d/i;
const LONE_QTY_RE = /^(?:@?\d+(?:\.\d+)?(?:kgs?|lbs?)?)$/i;
/** Words people put in front of an exercise ("did bench 3x8", "log squat 5x5"). */
const LEADING_FILLER_RE = /^(?:did|do|done|log|logged|add|added)$/i;

const MAX_LIST_REPS = 30;
const isRepCount = (text: string) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_LIST_REPS;

/**
 * Comma-separated rep counts ("8,8,6 at 80", "8, 8, 6 @ 80"): every group but the last is a lone small whole number,
 * and the last is one too plus what the sets were done with. That reads as "8/8/6 @80". Weights stay weights:
 * "100, 105, 110" has nothing after the last, and 100 is no rep count.
 */
function repsListGroups(groups: Tok[][]): Tok[][] {
    if (groups.length < 2) return groups;
    const last = groups[groups.length - 1];
    const head = groups.slice(0, -1);
    const lastReps = last[0].text.replace(/reps$/i, "");
    const withWhat = last.length >= 2 && last.slice(1).some(t => /^@|^\d+(?:\.\d+)?(?:kgs?|lbs?)?$/i.test(t.text));
    if (!withWhat || !isRepCount(lastReps) || !head.every(g => g.length === 1 && isRepCount(g[0].text))) return groups;
    const list: Tok = {
        text: [...head.map(g => g[0].text), lastReps].join("/"),
        start: head[0][0].start,
        end: last[0].end,
    };
    return [[list, ...last.slice(1)]];
}

/**
 * "82,5 kg" is 82.5: a comma between digits is a decimal when one or two digits follow it and it belongs to a
 * weight (a unit comes after it, or "at" / "@" / "x" / a sign before it). "8,8,6" stays a list. Same length, so
 * spans still point into the original text.
 */
const DECIMAL_AFTER_RE = /(?<=(?:\bat|@|\bwith|\bfor|\bx|×|\bby|\bplus|\bminus|[+\-−])\s*)(\d+),(\d{1,2})(?!\d)(?!,\d)/gi;
const DECIMAL_BEFORE_UNIT_RE = /(\d+),(\d{1,2})(?=\s*(?:kgs?|kilos?|kilograms?|lbs?|pounds?)\b)(?!,\d)/gi;
const decimalCommas = (text: string) => text.replace(DECIMAL_AFTER_RE, "$1.$2").replace(DECIMAL_BEFORE_UNIT_RE, "$1.$2");

function parseSegment(rawInput: string): QuickLogParse {
    const input = decimalCommas(rawInput);
    const raw: Tok[] = [];
    for (const m of input.matchAll(/,|[^\s,]+/g)) {
        // Sentence punctuation after a word ("80 kg.", "3x8 :") is not part of it; "25:30" keeps its colon.
        const text = m[0] === "," ? m[0] : m[0].replace(/[.:!?]+$/, "");
        if (text) raw.push({ text, start: m.index, end: m.index + text.length });
    }
    const all = signWords(numberWordsToDigits(raw));

    let firstNotation = all.findIndex(t => t.text !== "," && NOTATION_START_RE.test(t.text));
    // "bench at 80", "bike for 45 min": the filler belongs to the notation, not to the name.
    while (firstNotation > 0 && FILLER_RE.test(all[firstNotation - 1].text)) firstNotation--;
    const nameToks = (firstNotation === -1 ? all : all.slice(0, firstNotation))
        .filter(t => t.text !== "," && !/^[-–—:]+$/.test(t.text))
        .map(t => (/^ran$/i.test(t.text) ? { ...t, text: "run" } : t));
    while (nameToks.length > 1 && LEADING_FILLER_RE.test(nameToks[0].text)) nameToks.shift();
    while (nameToks.length > 1 && /^(?:did|done)$/i.test(nameToks[nameToks.length - 1].text)) nameToks.pop();
    const rest = firstNotation === -1 ? [] : normalizeNotation(all.slice(firstNotation));

    const name = nameToks.map(t => t.text).join(" ");
    const unrecognized: Span[] = [];
    const flag = (t: Tok) => unrecognized.push({ start: t.start, end: t.end, text: input.slice(t.start, t.end) });

    // Glue split tokens ("80 kg", "3 x 8"), then cut into groups: at commas, and before a second "80x8" ("80x8 85x6").
    const merged = mergeTokens(rest);
    let groups: Tok[][] = [[]];
    for (const t of merged) {
        const cur = groups[groups.length - 1];
        if (t.text === ",") groups.push([]);
        else if (CROSSLIKE_RE.test(t.text) && cur.some(x => CROSSLIKE_RE.test(x.text))) groups.push([t]);
        else cur.push(t);
    }
    groups = groups.filter(g => g.length > 0);
    // "3x8, 80kg": what follows a lone "3x8" is its weight, not another set.
    if (groups.length > 1 && groups[0].some(t => CROSSLIKE_RE.test(t.text)) && groups.slice(1).every(g => g.length === 1 && LONE_QTY_RE.test(g[0].text))) {
        groups = [groups.flat()];
    }
    // "8,8,6 at 80": lone rep counts, then the last one with its weight, are one set each.
    groups = repsListGroups(groups);
    const nonEmpty = groups;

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

/** One exercise's worth of text: "bench 3x8 80", "bench three sets of eight at eighty". */
export function parseQuickLog(input: string): QuickLogParse {
    return parseSegment(input);
}

const SEPARATOR_RE = /;|\r?\n|\band\b|\bthen\b|&|\+(?=\s)|,/gi;
const NUMBER_WORD_RE = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/i;
const hasNotation = (text: string) => /\d|\b(?:rir|rpe)\b/i.test(text) || NUMBER_WORD_RE.test(text);

/** True when `text` carries on a set ("30 seconds", "85 x 6", "eighty five for 6") rather than starting a new exercise. */
function continuesNotation(text: string): boolean {
    if (/^\s*(?:\d|[+\-−@]|(?:rir|rpe)\b)/i.test(text)) return true;
    const toks: Tok[] = [];
    for (const m of text.slice(0, 80).matchAll(/[^\s,]+/g)) toks.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    if (toks.length === 0) return false;
    if (CONNECTOR_RE.test(toks[0].text)) return true;
    const run = numberRun(toks, 0);
    return !!run && (!toks[run.len] || isConnector(toks[run.len]));
}

/**
 * A whole line, possibly several exercises: "bench 3x8 80 and curls 3x12 14", split on " and ", "then", "&", " + ",
 * "," or ";" or a newline. A soft separator (everything but ";" and a newline) only splits when what comes before has
 * notation and what follows starts a new exercise, so "chin and dip 3x8" and "run 25 minutes and 30 seconds" stay whole.
 * Spans in the result point into the whole line.
 */
export function parseQuickLogLine(input: string): QuickLogParse[] {
    const pieces: { start: number; end: number; hard: boolean }[] = [];
    let at = 0;
    for (const m of input.matchAll(SEPARATOR_RE)) {
        const sep = m[0].toLowerCase();
        const hard = sep === ";" || sep.includes("\n");
        if (!hard) {
            // Words and symbols must stand alone ("sandbag" is not "and"); a comma needs no space.
            const word = sep !== ",";
            if (word && (!/\s/.test(input[m.index - 1] ?? "") || !/\s/.test(input[m.index + sep.length] ?? ""))) continue;
            if (continuesNotation(input.slice(m.index + sep.length))) continue;
        }
        pieces.push({ start: at, end: m.index, hard });
        at = m.index + m[0].length;
    }
    pieces.push({ start: at, end: input.length, hard: true });

    // A piece with nothing to log yet, followed by "and", is part of a name: glue it to the next piece.
    const segments: { start: number; end: number }[] = [];
    let pending: number | null = null;
    for (const piece of pieces) {
        const from: number = pending ?? piece.start;
        if (!piece.hard && !hasNotation(input.slice(piece.start, piece.end))) { pending = from; continue; }
        pending = null;
        segments.push({ start: from, end: piece.end });
    }

    return segments
        .filter(seg => input.slice(seg.start, seg.end).trim().length > 0)
        .map(seg => {
            const parsed = parseSegment(input.slice(seg.start, seg.end));
            return { ...parsed, unrecognized: parsed.unrecognized.map(u => ({ ...u, start: u.start + seg.start, end: u.end + seg.start })) };
        });
}

/** "00:25:30" (the API's duration format) for a number of seconds. */
export function secondsToDuration(total: number): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(Math.round(total % 60))}`;
}
