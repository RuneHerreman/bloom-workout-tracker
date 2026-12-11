import { useId, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { CornerDownLeft, Zap } from "lucide-react";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import type { LoggedSet } from "../logbook/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { PreviousSetsLookup } from "../logbook/logbookUtils.ts";
import { parseQuickLog, type Span } from "./parse.ts";
import { matchExercises } from "./match.ts";
import { buildSets, FALLBACK_DEFAULTS, summarizeSets, type SetDefaults } from "./buildSets.ts";
import "./quicklog.css";

interface QuickLogFieldProps {
    exercises: readonly Exercise[];
    /** Exercise ids, most recently logged first (see `recentExerciseIds`); biases ambiguous names. */
    recentExerciseIds?: readonly string[];
    /** Last time's sets, so a bare "80" is in the unit you used before. */
    previousSets?: PreviousSetsLookup;
    /** `sets` is empty when only an exercise name was typed. */
    onAdd: (exercise: Exercise, sets: LoggedSet[]) => void;
}

/** Quick-log: one line of notation, previewed before it is added. Renders nothing when switched off. */
function QuickLogField(props: QuickLogFieldProps) {
    const { preferences } = usePreferences();
    if (!preferences.loggingAids.quickLog) return null;
    return <QuickLogInner {...props} />;
}

function highlight(text: string, spans: readonly Span[]): ReactNode {
    const out: ReactNode[] = [];
    let at = 0;
    spans.forEach((s, i) => {
        if (s.start > at) out.push(text.slice(at, s.start));
        out.push(<mark key={i} className="quicklog-unknown">{s.text}</mark>);
        at = s.end;
    });
    if (at < text.length) out.push(text.slice(at));
    return out;
}

function QuickLogInner({ exercises, recentExerciseIds = [], previousSets, onAdd }: QuickLogFieldProps) {
    const [text, setText] = useState("");
    const [attempted, setAttempted] = useState(false);
    // The exercise the user picked among several matches, for this text only.
    const [picked, setPicked] = useState<{ query: string; id: string } | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const listId = useId();

    const parse = useMemo(() => parseQuickLog(text), [text]);
    const matches = useMemo(
        () => (parse.name ? matchExercises(parse.name, exercises, recentExerciseIds) : []),
        [parse.name, exercises, recentExerciseIds],
    );
    const chosen = (picked && picked.query === parse.name && matches.find(m => m.exercise.id === picked.id)) || matches[0];
    const exercise = chosen?.exercise;

    const defaults = useMemo<SetDefaults>(() => {
        const last = exercise ? previousSets?.(exercise.id)?.[0] : undefined;
        return {
            weightUnit: last?.weightUnit ?? FALLBACK_DEFAULTS.weightUnit,
            distanceUnit: last?.distanceUnit ?? FALLBACK_DEFAULTS.distanceUnit,
        };
    }, [exercise, previousSets]);
    const built = useMemo(() => (exercise ? buildSets(parse.sets, exercise.type, defaults, !!exercise.bodyweightShare) : null), [exercise, parse.sets, defaults]);

    const trimmed = text.trim();
    const canAdd = !!exercise && !!built && !built.problem && parse.ok;

    function submit(e: FormEvent) {
        e.preventDefault();
        if (!trimmed) return;
        setAttempted(true);
        if (!canAdd || !exercise || !built) return;
        onAdd(exercise, built.sets);
        setText("");
        setPicked(null);
        setAttempted(false);
        inputRef.current?.focus();
    }

    const showPreview = trimmed.length > 0;
    const unknown = parse.unrecognized;
    const problem = !parse.name ? "Start with the exercise, for example \"bench 3x8 80\"."
        : unknown.length ? `Didn't understand ${unknown.map(u => `"${u.text}"`).join(", ")}.`
        : !exercise ? `No exercise found for "${parse.name}".`
        : built?.problem ?? null;

    return (
        <form className="quicklog" onSubmit={submit} role="search" aria-label="Quick-log">
            <div className="quicklog-row">
                <Zap size={15} aria-hidden className="quicklog-icon" />
                <input
                    ref={inputRef}
                    className="quicklog-input"
                    type="text"
                    value={text}
                    onChange={e => { setText(e.target.value); setAttempted(false); }}
                    placeholder="Quick-log: bench 3x8 80, run 5k 25:30"
                    aria-label="Quick-log"
                    aria-describedby={showPreview ? listId : undefined}
                    aria-invalid={attempted && !canAdd}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="done"
                />
                <button type="submit" className="quicklog-add" disabled={!trimmed}>
                    <CornerDownLeft size={14} aria-hidden />
                    <span className="quicklog-add-text">Add</span>
                </button>
            </div>

            {showPreview && (
                <div className="quicklog-preview" id={listId} aria-live="polite">
                    {attempted && unknown.length > 0 && (
                        <p className="quicklog-echo">{highlight(text, unknown)}</p>
                    )}
                    {exercise && (
                        <>
                            <p className="quicklog-exercise">{exercise.name}</p>
                            {built && !built.problem && (
                                <ul className="quicklog-sets">
                                    {built.sets.length === 0
                                        ? <li>Just the exercise; fill in the sets after.</li>
                                        : summarizeSets(built.sets, !!exercise?.bodyweightShare).map(line => <li key={line}>{line}</li>)}
                                </ul>
                            )}
                            {matches.length > 1 && (
                                <div className="quicklog-choices" role="radiogroup" aria-label="Which exercise?">
                                    {matches.map(m => (
                                        <button
                                            key={m.exercise.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={m.exercise.id === exercise.id}
                                            className={`quicklog-choice${m.exercise.id === exercise.id ? " selected" : ""}`}
                                            onClick={() => setPicked({ query: parse.name, id: m.exercise.id })}
                                        >
                                            {m.exercise.name}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                    {problem && (
                        <p className={`quicklog-problem${attempted ? " shown" : ""}`} role={attempted ? "alert" : undefined}>{problem}</p>
                    )}
                </div>
            )}
        </form>
    );
}

export default QuickLogField;
