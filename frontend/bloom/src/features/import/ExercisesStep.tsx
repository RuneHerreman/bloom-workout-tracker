import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Ban, Check, CheckCheck, Plus, Search } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Chip from "../../components/ui/Chip.tsx";
import Input from "../../components/ui/Input.tsx";
import Field from "../../components/ui/Field.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import type { Exercise } from "../exercises/api.ts";
import InlineArrow from "../../components/ui/InlineArrow.tsx";
import type { ExerciseType } from "../../types.ts";
import { nameSimilarity, rankExercises } from "../export/importData.ts";
import { candidatesFor, choiceProblem, statusOf, type Choice, type Evidence, type Status } from "./importSession.ts";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";
import {t, tn} from "../../i18n/index.ts";

const TYPES: ExerciseType[] = ["Strength", "Cardio", "Plyometric"];
const span = (a: Date | null, b: Date | null) => {
    if (!a || !b) return "";
    const f = (d: Date) => d.toLocaleDateString(locale(), { month: "short", year: "numeric" });
    return f(a) === f(b) ? f(a) : t("{value} to {value2}", { value: f(a), value2: f(b) });
};

type Filter = Status | "all";

interface Props {
    keys: string[];
    evidence: Map<string, Evidence>;
    choices: Map<string, Choice>;
    catalog: Exercise[];
    logged: Map<string, number>;
    onChoose: (key: string, choice: Choice) => void;
    onBulk: (updates: [string, Choice][]) => void;
    onBack: () => void;
    onNext: () => void;
}

/** Step 2: every exercise name in the file on the left, the one you're deciding on the right. */
function ExercisesStep({ keys, evidence, choices, catalog, logged, onChoose, onBulk, onBack, onNext }: Props) {
    const byId = useMemo(() => new Map(catalog.map(e => [e.id, e])), [catalog]);
    const catalogNames = useMemo(() => new Set(catalog.map(e => e.name.trim().toLowerCase())), [catalog]);
    const muscleOptions = useMemo(() => [...new Set(catalog.flatMap(e => e.targetMuscles))].sort(), [catalog]);

    // Names that need a look first, then the biggest ones.
    const ordered = useMemo(() => [...keys].sort((a, b) => {
        const sa = statusOf(choices.get(a)) === "check" ? 0 : 1, sb = statusOf(choices.get(b)) === "check" ? 0 : 1;
        return sa - sb || (evidence.get(b)?.sets ?? 0) - (evidence.get(a)?.sets ?? 0);
        // Order is fixed when the step opens so rows don't jump while you work.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [keys, evidence]);

    const counts = { check: 0, matched: 0, new: 0, skip: 0 } as Record<Status, number>;
    for (const k of keys) counts[statusOf(choices.get(k))]++;
    const [filter, setFilter] = useState<Filter>(counts.check > 0 ? "check" : "all");
    const visible = ordered.filter(k => filter === "all" || statusOf(choices.get(k)) === filter);
    const [selected, setSelected] = useState<string | null>(() => ordered.find(k => statusOf(choices.get(k)) === "check") ?? ordered[0] ?? null);
    const [detailOpen, setDetailOpen] = useState(false); // phones: the detail covers the list
    const listRef = useRef<HTMLUListElement>(null);

    const newNamesExcept = (key: string) => new Set(
        keys.filter(k => k !== key).map(k => choices.get(k)?.decision).filter(d => d?.kind === "create").map(d => (d as { name: string }).name.trim().toLowerCase())
    );
    const problems = keys.filter(k => choiceProblem(choices.get(k), catalogNames, newNamesExcept(k)));

    // After a decision, move to the next name that still needs a look.
    function decide(key: string, choice: Choice) {
        onChoose(key, choice);
        const i = ordered.indexOf(key);
        const next = [...ordered.slice(i + 1), ...ordered.slice(0, i)].find(k => k !== key && statusOf(choices.get(k)) === "check");
        if (next) setSelected(next);
        else setDetailOpen(false);
    }

    // A likely match that isn't certain enough to pick by itself: offered on the row, so nobody adds a duplicate by accident.
    const closest = useMemo(() => new Map(keys.map(k => [k, candidatesFor(evidence.get(k)?.name ?? k, catalog).best?.exercise ?? null])), [keys, evidence, catalog]);
    const suggestions = keys.filter(k => { const c = choices.get(k); return c && !c.checked && c.decision.kind === "existing" && c.decision.exerciseId; });
    const unsure = keys.filter(k => { const c = choices.get(k); return c && !c.checked && c.decision.kind === "create"; });

    // Keyboard: ↑/↓ move through the list, Enter accepts the best match, N adds as new.
    const detailApi = useRef<{ acceptBest: () => void; addNew: () => void; skip: () => void } | null>(null);
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            const entry = e.target as HTMLElement;
            if (entry.closest("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
            const i = selected ? visible.indexOf(selected) : -1;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next = visible[Math.min(visible.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
                if (next) setSelected(next);
            } else if (e.key === "Enter" && !entry.closest("button, a")) {
                e.preventDefault();
                detailApi.current?.acceptBest();
            } else if (e.key.toLowerCase() === "n") {
                e.preventDefault();
                detailApi.current?.addNew();
            } else if (e.key.toLowerCase() === "s") {
                e.preventDefault();
                detailApi.current?.skip();
            }
        }
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [visible, selected]);

    useEffect(() => {
        listRef.current?.querySelector<HTMLElement>(".imp-name.selected")?.scrollIntoView({ block: "nearest" });
    }, [selected]);

    const done = counts.matched + counts.new;
    const sel = selected ? evidence.get(selected) : undefined;

    return (
        <div className="imp-step">
            <div className={`imp-split${detailOpen ? " detail-open" : ""}`}>
                <Card as="section" className="imp-queue" aria-label={t("Exercise names in your file")}>
                    <div className="imp-queue-head">
                        <div className="imp-queue-title">
                            <h2>{t("Exercises")}</h2>
                            <span>{t("{done} of {count} done", { done, count: keys.length })}</span>
                        </div>
                        <div className="imp-progress" aria-hidden><span style={{ width: `${keys.length ? (done / keys.length) * 100 : 100}%` }} /></div>
                        <Segmented label={t("Show")} size="sm" fill value={filter} onChange={setFilter}
                            options={([["check", t("To check")], ["matched", "Matched"], ["new", "New"], ["skip", "Skipped"], ["all", "All"]] as [Filter, string][])
                                .filter(([f]) => f !== "skip" || counts.skip > 0)
                                .map(([f, label]) => ({ value: f, label: `${label} ${f === "all" ? keys.length : counts[f as Status]}` }))} />
                        {filter === "check" && (suggestions.length > 0 || unsure.length > 0) && (
                            <div className="imp-bulk">
                                {suggestions.length > 0 && (
                                    <Button size="sm" variant="soft" icon={<CheckCheck aria-hidden />} onClick={() => onBulk(suggestions.map(k => [k, { ...choices.get(k)!, checked: true }]))}>
                                        {t("Accept {value}", { value: tn(suggestions.length, "{count} suggestion", "{count} suggestions") })}
                                    </Button>
                                )}
                                {unsure.length > 0 && (
                                    <Button size="sm" variant="soft" icon={<Plus aria-hidden />} onClick={() => onBulk(unsure.map(k => [k, { ...choices.get(k)!, checked: true }]))}>
                                        {t("Add {count} as new", { count: unsure.length })}
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>
                    <ul className="imp-names" ref={listRef}>
                        {visible.length === 0 && <li className="imp-empty">{filter === "check" ? t("Every name is decided.") : t("Nothing here.")}</li>}
                        {visible.map(k => {
                            const ev = evidence.get(k)!;
                            const c = choices.get(k);
                            const st = statusOf(c);
                            const target = c?.decision.kind === "existing" ? byId.get(c.decision.exerciseId ?? "")?.name : null;
                            const bad = problems.includes(k);
                            return (
                                <li key={k}>
                                    <button
                                        type="button"
                                        className={`imp-name ${st}${selected === k ? " selected" : ""}${bad ? " bad" : ""}`}
                                        onClick={() => { setSelected(k); setDetailOpen(true); }}
                                    >
                                        <span className="imp-name-dot" aria-hidden />
                                        <span className="imp-name-text">
                                            <span className="imp-name-file">{ev.name}</span>
                                            <span className="imp-name-sub">
                                                {st === "matched" ? <><InlineArrow />{target}</> : st === "new" ? t("New exercise") : st === "skip" ? t("Not imported") : target ? <><InlineArrow />{t("{target}, not checked", { target })}</> : <><InlineArrow />{t("New exercise, not checked")}</>}
                                            </span>
                                        </span>
                                        <span className="imp-name-sets">{tn(ev.sets, "{count} set", "{count} sets")}</span>
                                    </button>
                                    {st === "check" && !target && closest.get(k) && (
                                        <Button variant="soft" size="sm" className="imp-name-use" onClick={() => onChoose(k, { decision: { kind: "existing", exerciseId: closest.get(k)!.id }, checked: true })}>
                                            {t("Use {name}", { name: closest.get(k)!.name })}
                                        </Button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </Card>

                <Card as="section" className="imp-detail" aria-label={t("Decide")}>
                    {selected && sel ? (
                        <Detail
                            key={selected}
                            ev={sel}
                            choice={choices.get(selected)!}
                            catalog={catalog}
                            byId={byId}
                            logged={logged}
                            muscleOptions={muscleOptions}
                            problem={choiceProblem(choices.get(selected), catalogNames, newNamesExcept(selected))}
                            onDecide={c => decide(selected, c)}
                            onChange={c => onChoose(selected, c)}
                            onClose={() => setDetailOpen(false)}
                            apiRef={detailApi}
                        />
                    ) : <p className="imp-muted">{t("Choose a name on the left.")}</p>}
                </Card>
            </div>

            <div className="imp-footer" role="group" aria-label={t("Actions")}>
                <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onBack}>{t("Back")}</Button>
                                <span className="imp-muted imp-footer-note">
                    {problems.length > 0
                        ? (problems.length === 1 ? t("{count} name still needs a fix", { count: problems.length }) : t("{count} names still need a fix", { count: problems.length }))
                        : counts.check > 0 ? t("{check} left to check", { check: counts.check }) : t("All exercises decided")}
                </span>
                <Button variant="primary" iconEnd={<ArrowRight aria-hidden />} disabled={problems.length > 0} onClick={onNext}>{t("Review import")}</Button>
            </div>
            <p className="imp-keys imp-muted" aria-hidden><kbd>↑</kbd><kbd>↓</kbd>{" "}{t("move ·")}{" "}<kbd>{t("Enter")}</kbd>{" "}{t("use best match ·")}{" "}<kbd>N</kbd>{" "}{t("add as new ·")}{" "}<kbd>S</kbd>{" "}{t("skip")}</p>
        </div>
    );
}

interface DetailProps {
    ev: Evidence;
    choice: Choice;
    catalog: Exercise[];
    byId: Map<string, Exercise>;
    logged: Map<string, number>;
    muscleOptions: string[];
    problem: string | null;
    onDecide: (c: Choice) => void;
    onChange: (c: Choice) => void;
    onClose: () => void;
    apiRef: React.MutableRefObject<{ acceptBest: () => void; addNew: () => void; skip: () => void } | null>;
}

function Detail({ ev, choice, catalog, byId, logged, muscleOptions, problem, onDecide, onChange, onClose, apiRef }: DetailProps) {
    const { best, alternatives } = useMemo(() => candidatesFor(ev.name, catalog), [ev.name, catalog]);
    const [query, setQuery] = useState("");
    const initialNew = choice.decision.kind === "create" ? choice.decision : { kind: "create" as const, name: ev.name, type: ev.type ?? "Strength", muscles: ev.muscles };
    const [draft, setDraft] = useState(initialNew);

    const results = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        const contains = catalog.filter(e => e.name.toLowerCase().includes(q)).sort((a, b) => nameSimilarity(q, b.name) - nameSimilarity(q, a.name));
        const similar = rankExercises(q, catalog).filter(r => r.score >= 0.5 && !contains.includes(r.exercise)).map(r => r.exercise);
        return [...contains, ...similar].slice(0, 6);
    }, [query, catalog]);

    const chosenId = choice.decision.kind === "existing" ? choice.decision.exerciseId : null;
    const pick = (id: string) => onDecide({ decision: { kind: "existing", exerciseId: id }, checked: true });
    const addNew = () => onDecide({ decision: { ...draft, name: draft.name.trim() || ev.name }, checked: true });

    const skip = () => onDecide({ decision: { kind: "skip" }, checked: true });
    useEffect(() => {
        apiRef.current = { acceptBest: () => best && pick(best.exercise.id), addNew, skip };
    });

    const chosen = chosenId ? byId.get(chosenId) : null;
    const updateDraft = (next: typeof draft) => {
        setDraft(next);
        if (choice.decision.kind === "create") onChange({ ...choice, decision: next });
    };
    // Only say something when it adds to what's on screen: a decision made, or nothing to suggest.
    const status = choice.checked
        ? chosen ? <><Check size={14} aria-hidden />{" "}{t("Linked to")}{" "}<b>{chosen.name}</b></>
        : choice.decision.kind === "skip" ? <><Ban size={14} aria-hidden />{" "}{t("Not imported: its sets are left out")}</>
        : <><Check size={14} aria-hidden />{" "}{t("Added as a new")}{" "}<b>{choice.decision.kind === "create" ? choice.decision.type.toLowerCase() : ""}</b>{" "}{t("exercise")}</>
        : !best ? <>{t("No close match. Pick an exercise below or add it as new.")}</> : null;
    const usingBest = !!best && chosenId === best.exercise.id && choice.checked;
    const addingNew = choice.decision.kind === "create" && choice.checked;

    return (
        <div className="imp-detail-inner">
            <Button variant="ghost" size="sm" className="imp-detail-back" icon={<ArrowLeft aria-hidden />} onClick={onClose}>{t("All names")}</Button>

            <header className="imp-detail-head">
                                <h2 className="imp-detail-name">{ev.name}</h2>
                <p className="imp-muted">
                    {t("{value} in {value2}", { value: tn(ev.sets, "{count} set", "{count} sets"), value2: tn(ev.workouts, "{count} workout", "{count} workouts") })}{ev.templates ? `, ${tn(ev.templates, "{count} template", "{count} templates")}` : ""}
                    {ev.first && <> · {span(ev.first, ev.last)}</>}
                    {ev.range && <> · {ev.range}</>}
                </p>
                {ev.samples.length > 0 && <p className="imp-samples">{ev.samples.join("   ·   ")}</p>}
            </header>

            {status && <p className={`imp-status${choice.checked ? " done" : ""}`}>{status}</p>}

            {best && (
                <div className={`ui-panel imp-best${usingBest ? " chosen" : ""}`}>
                    <div className="imp-best-text">
                        <p className="imp-eyebrow accent">{best.score >= 0.99 ? t("Same name") : choice.checked ? t("Best match") : t("Suggested")}</p>
                        <p className="imp-best-name">{best.exercise.name}</p>
                        <p className="imp-muted small">
                            {best.exercise.type}{best.exercise.targetMuscles.length ? ` · ${best.exercise.targetMuscles.join(", ")}` : ""}
                            {logged.get(best.exercise.id) ? t(" · logged {value}", { value: tn(logged.get(best.exercise.id)!, "{count} time", "{count} times") }) : ""}
                        </p>
                    </div>
                    <Button variant={usingBest ? "secondary" : "primary"} icon={usingBest ? <Check aria-hidden /> : undefined} onClick={() => pick(best.exercise.id)}>
                        {usingBest ? t("Using this") : t("Use this")}
                    </Button>
                </div>
            )}

            <section className="imp-other" aria-label={best ? t("Or another exercise") : t("Match to an exercise")}>
                <p className="imp-eyebrow">{best ? t("Or another exercise") : t("Match to an exercise")}</p>
                {alternatives.length > 0 && (
                    <div className="imp-chips">
                        {alternatives.map(a => <Chip key={a.id} selected={chosenId === a.id} onClick={() => pick(a.id)}>{a.name}</Chip>)}
                    </div>
                )}
                <Input icon={<Search aria-hidden />} value={query} placeholder={t("Search your {count} exercises", { count: catalog.length })} aria-label={t("Search your exercises")} onChange={e => setQuery(e.target.value)} />
                {results.length > 0 && (
                    <ul className="ui-menu-list imp-results">
                        {results.map(r => (
                            <li key={r.id}>
                                <button type="button" className="ui-menu-item" onClick={() => pick(r.id)}>
                                    <span className="ui-menu-label">{r.name}<small className="imp-result-sub">{r.type}{r.targetMuscles.length ? ` · ${r.targetMuscles.slice(0, 2).join(", ")}` : ""}</small></span>
                                    {chosenId === r.id && <Check size={14} aria-hidden />}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {query.trim() && results.length === 0 && <p className="imp-muted small">{t("No exercise called “{value}”. Add it as new below.", { value: query.trim() })}</p>}
            </section>

            <section className={`imp-new${choice.decision.kind === "create" ? " chosen" : ""}`} aria-label={t("Add as new exercise")}>
                <p className="imp-eyebrow">{t("Or add it as new")}</p>
                <Field label={t("Name")} error={choice.decision.kind === "create" ? problem : null}>
                    <Input value={draft.name} onChange={e => updateDraft({ ...draft, name: e.target.value })} />
                </Field>
                <Segmented label={t("Type")} size="sm" options={TYPES.map(entry => ({ value: entry, label: entry }))} value={draft.type} onChange={entry => updateDraft({ ...draft, type: entry })} />
                <details className="imp-muscles">
                    <summary>{t("Muscles")}{draft.muscles.length > 0 ? `: ${draft.muscles.join(", ")}` : ` ${t("(optional)")}`}</summary>
                    <div className="imp-chips">
                        {muscleOptions.map(m => {
                            const on = draft.muscles.includes(m);
                            return <Chip key={m} selected={on} onClick={() => updateDraft({ ...draft, muscles: on ? draft.muscles.filter(x => x !== m) : [...draft.muscles, m] })}>{m}</Chip>;
                        })}
                    </div>
                </details>
                <div className="imp-actions">
                    <Button variant="secondary" icon={addingNew ? <Check aria-hidden /> : <Plus aria-hidden />} onClick={addNew}>
                        {addingNew ? t("Adding as new") : t("Add as new exercise")}
                    </Button>
                </div>
            </section>

            <div className="imp-skip">
                <span className="imp-muted small">{t("A placeholder or a note, not an exercise?")}</span>
                <Button variant="ghost" size="sm" icon={choice.decision.kind === "skip" ? <Check aria-hidden /> : <Ban aria-hidden />} onClick={skip}>
                    {choice.decision.kind === "skip" ? t("Skipped") : t("Don't import it")}
                </Button>
            </div>
        </div>
    );
}

export default ExercisesStep;
