import { useId, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { CornerDownLeft, Mic, Zap } from "../../components/icons/index.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import Chip from "../../components/ui/Chip.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import type { LoggedSet } from "../logbook/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { PreviousSetsLookup } from "../logbook/logbookUtils.ts";
import { describeGroup, groupSets } from "../logbook/groupSets.ts";
import { parseQuickLogLine, type QuickLogParse } from "./parse.ts";
import { matchExercises, type ExerciseMatch } from "./match.ts";
import { buildSets, describeSet, FALLBACK_DEFAULTS, type BuiltSets, type SetDefaults } from "./buildSets.ts";
import { cleanTranscript, useSpeechInput } from "./speech.ts";
import "./quicklog.css";
import {t} from "../../i18n/index.ts";

interface QuickLogFieldProps {
    exercises: readonly Exercise[];
    /** Exercise ids, most recently logged first (see `recentExerciseIds`); biases ambiguous names. */
    recentExerciseIds?: readonly string[];
    /** Last time's sets, so a bare "80" is in the unit you used before. */
    previousSets?: PreviousSetsLookup;
    /** Called once per exercise in the line; `sets` is empty when only an exercise name was typed. */
    onAdd: (exercise: Exercise, sets: LoggedSet[]) => void;
}

/** Quick-log: one line of notation, previewed before it is added. Renders nothing when switched off. */
function QuickLogField(props: QuickLogFieldProps) {
    const { preferences } = usePreferences();
    if (!preferences.loggingAids.quickLog) return null;
    return <QuickLogInner {...props} voice={preferences.loggingAids.voiceInput} />;
}

/** What the syntax sheet offers to try: tapping one fills the field. */
const EXAMPLES: { text: string; what: string }[] = [
    { text: "bench 3x8 80", what: "3 sets of 8 at 80" },
    { text: "bench 3 sets of 8 at 80 kg", what: t("the same, in words") },
    { text: "bench 3x8 60 80 40", what: t("a weight per set") },
    { text: "bench 80 kilos for 8 reps", what: t("one set") },
    { text: "run 5k 25:30", what: t("distance and time") },
    { text: "bench 3x8 80 and curls 3x12 14", what: t("several exercises at once") },
];

interface Resolved {
    parse: QuickLogParse;
    matches: ExerciseMatch[];
    exercise: Exercise | undefined;
    built: BuiltSets | null;
    /** Why this one can't be added; null when it can. */
    problem: ReactNode | null;
}

function chipText(group: ReturnType<typeof groupSets>[number], bodyweight: boolean): string {
    const { set, count } = group;
    if (set.type !== "Cardio" && set.reps === null) return `${count > 1 ? `${count} × ` : ""}${describeSet(set, bodyweight)}`;
    const { main, side } = describeGroup(group, bodyweight);
    return `${main} ${side}`;
}

function QuickLogInner({ exercises, recentExerciseIds = [], previousSets, onAdd, voice }: QuickLogFieldProps & { voice: boolean }) {
    const [text, setText] = useState("");
    const [attempted, setAttempted] = useState(false);
    // The entry whose other matches are open.
    const [changing, setChanging] = useState<number | null>(null);
    // The exercise picked among several matches, per entry and for that name only.
    const [picked, setPicked] = useState<Record<number, { query: string; id: string }>>({});
    const inputRef = useRef<HTMLInputElement>(null);
    const listId = useId();
    const speech = useSpeechInput((heard, final) => { setText(final ? cleanTranscript(heard) : heard); setAttempted(false); });

    const entries = useMemo(() => parseQuickLogLine(text), [text]);
    const resolved = useMemo<Resolved[]>(() => entries.map((parse, i) => {
        const matches = parse.name ? matchExercises(parse.name, exercises, recentExerciseIds) : [];
        const pick = picked[i];
        const chosen = (pick && pick.query === parse.name && matches.find(m => m.exercise.id === pick.id)) || matches[0];
        const exercise = chosen?.exercise;
        const last = exercise ? previousSets?.(exercise.id)?.[0] : undefined;
        const defaults: SetDefaults = {
            weightUnit: last?.weightUnit ?? FALLBACK_DEFAULTS.weightUnit,
            distanceUnit: last?.distanceUnit ?? FALLBACK_DEFAULTS.distanceUnit,
        };
        const built = exercise ? buildSets(parse.sets, exercise.type, defaults, !!exercise.bodyweightShare) : null;
        const unknown = parse.unrecognized;
        const problem = !parse.name ? t("Start with the exercise, for example \"bench 3x8 80\".")
            : unknown.length ? <>{t("Didn't understand")}{" "}{unknown.map((u, k) => <span key={k}>{k > 0 && ", "}<mark className="quicklog-unknown">{u.text}</mark></span>)}.</>
            : !exercise ? t("No exercise matches \"{name}\".", { name: parse.name })
            : built?.problem ?? null;
        return { parse, matches, exercise, built, problem };
    }), [entries, exercises, recentExerciseIds, picked, previousSets]);

    const trimmed = text.trim();
    const canAdd = resolved.length > 0 && resolved.every(r => r.problem === null);

    function submit(e: FormEvent) {
        e.preventDefault();
        if (!trimmed) return;
        setAttempted(true);
        if (!canAdd) return;
        // Nothing is added before this: the chips are a preview, Add is the commit.
        for (const r of resolved) if (r.exercise && r.built) onAdd(r.exercise, r.built.sets);
        setText("");
        setPicked({});
        setAttempted(false);
        inputRef.current?.focus();
    }

    const listening = speech.state === "listening";
    const showMic = voice && speech.supported;
    return (
        <form className="quicklog" onSubmit={submit} role="search" aria-label={t("Quick-log")}>
            <div className="ui-card quicklog-row">
                <Zap size={15} aria-hidden className="quicklog-icon" />
                <input
                    ref={inputRef}
                    className="quicklog-input"
                    type="text"
                    value={text}
                    onChange={e => { setText(e.target.value); setAttempted(false); }}
                    placeholder={listening ? t("Listening…") : t("Quick-log: bench 3x8 80, run 5k 25:30")}
                    aria-label={t("Quick-log")}
                    aria-describedby={trimmed ? listId : undefined}
                    aria-invalid={attempted && !canAdd}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="done"
                />
                <InfoHint title={t("Quick-log syntax")} label={t("How quick-log works")} size={15}>
                    {close => (
                        <>
                            <ul className="quicklog-examples">
                                {EXAMPLES.map(ex => (
                                    <li key={ex.text}>
                                        <button type="button" className="quicklog-example" onClick={() => {
                                            setText(ex.text); setAttempted(false); close(); inputRef.current?.focus();
                                        }}>
                                            <code>{ex.text}</code>
                                            <span>{ex.what}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                            <p className="ui-field-hint">
                                {t("Tap one to try it. Also")}{" "}<code>rir 2</code>, <code>60s</code>, <code>+10</code>.
                                {showMic && t(" Voice uses your browser's speech service.")}
                            </p>
                        </>
                    )}
                </InfoHint>
                {showMic && (
                    <button
                        type="button"
                        className={`quicklog-mic${listening ? " listening" : ""}`}
                        aria-pressed={listening}
                        aria-label={listening ? t("Stop listening") : t("Speak your sets")}
                        onClick={listening ? speech.stop : speech.start}
                    >
                        <Mic size={18} aria-hidden />
                    </button>
                )}
                <button type="submit" className="quicklog-add" disabled={!trimmed}>
                    <CornerDownLeft size={14} aria-hidden />
                    <span className="quicklog-add-text">{t("Add")}</span>
                </button>
            </div>

            {speech.error && <p className="quicklog-problem shown" role="alert">{speech.error}</p>}

            {trimmed.length > 0 && (
                <div className="ui-card quicklog-preview" id={listId} aria-live="polite">
                    {resolved.map((r, i) => {
                        const bodyweight = !!r.exercise?.bodyweightShare;
                        const others = r.exercise ? r.matches.filter(m => m.exercise.id !== r.exercise?.id) : [];
                        const ok = r.exercise && r.built && !r.built.problem && !r.parse.unrecognized.length;
                        return (
                            <div className="quicklog-entry" key={i}>
                                {r.exercise && (
                                    <div className="quicklog-entry-head">
                                        <span className="quicklog-name">{r.exercise.name}</span>
                                        {others.length > 0 && (
                                            <button type="button" className="quicklog-change" aria-expanded={changing === i}
                                                onClick={() => setChanging(c => c === i ? null : i)}>
                                                <span className="ui-label">{changing === i ? t("Done") : t("Not this?")}</span>
                                            </button>
                                        )}
                                    </div>
                                )}
                                {changing === i && others.length > 0 && (
                                    <div className="quicklog-chips" role="group" aria-label={t("Other matches")}>
                                        {others.map(m => (
                                            <Chip key={m.exercise.id} sub
                                                onClick={() => { setPicked(p => ({ ...p, [i]: { query: r.parse.name, id: m.exercise.id } })); setChanging(null); }}>
                                                {m.exercise.name}
                                            </Chip>
                                        ))}
                                    </div>
                                )}
                                {ok && r.built && (r.built.sets.length === 0
                                    ? <p className="quicklog-hint">{t("Just the exercise; fill in the sets after.")}</p>
                                    : <div className="quicklog-chips">{groupSets(r.built.sets).map((g, gi) => <Chip key={gi}>{chipText(g, bodyweight)}</Chip>)}</div>)}
                                {r.problem && (
                                    <p className={`quicklog-problem${attempted || r.parse.unrecognized.length ? " shown" : ""}`} role={attempted ? "alert" : undefined}>{r.problem}</p>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </form>
    );
}

export default QuickLogField;
