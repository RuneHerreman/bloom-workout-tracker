import { useMemo } from "react";
import { AlertTriangle, Upload, ArrowLeft, Scale } from "lucide-react";
import type { Exercise } from "../exercises/api.ts";
import type { ParsedFile, ParsedExerciseRef } from "../export/importData.ts";
import type { Prepared } from "./importSession.ts";
import type { Fixes, Choice } from "./importSession.ts";
import { keyOf, statusOf } from "./importSession.ts";
import type { ParsedBody } from "../export/bodyImport.ts";
import Button from "../../components/ui/Button.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const fmtDate = (d: Date) => d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

// ── Step 3: review ────────────────────────────────────────────────────────────

function ReviewStep({ parsed, prepared, fixable, fixes, setFixes, duplicates, templates, existingTemplates, withTemplates, setWithTemplates, keys, choices, catalog, problems, body, onBack, onImport }: {
    parsed: ParsedFile;
    prepared: Prepared;
    fixable: Prepared;
    fixes: Fixes;
    setFixes: (f: Fixes) => void;
    duplicates: number;
    templates: number;
    existingTemplates: number;
    withTemplates: boolean;
    setWithTemplates: (v: boolean) => void;
    keys: string[];
    choices: Map<string, Choice>;
    catalog: Exercise[];
    problems: number;
    body: { fresh: ParsedBody[]; already: number };
    onBack: () => void;
    onImport: () => void;
}) {
    const byId = useMemo(() => new Map(catalog.map(e => [e.id, e])), [catalog]);
    const { ok: importable, rejected } = prepared;
    const sets = importable.reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.length, 0), 0);
    const newExercises = keys.filter(k => choices.get(k)?.decision.kind === "create");
    const matched = keys.filter(k => choices.get(k)?.decision.kind === "existing").length;
    const unchecked = keys.filter(k => statusOf(choices.get(k)) === "check").length;
    const { from, to } = useMemo(() => {
        const times = importable.map(w => w.loggedAt.getTime());
        return times.length ? { from: new Date(Math.min(...times)), to: new Date(Math.max(...times)) } : { from: null, to: null };
    }, [importable]);
    const nameFor = (ref: ParsedExerciseRef) => {
        const d = choices.get(keyOf(ref.name))?.decision;
        return d?.kind === "existing" ? byId.get(d.exerciseId ?? "")?.name ?? ref.name : d?.kind === "create" ? d.name : ref.name;
    };

    // Workouts per month across the range, as a small bar strip.
    const months = useMemo(() => {
        if (!from || !to) return [];
        const out: { key: string; label: string; count: number }[] = [];
        for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
            out.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString(locale(), { month: "short", year: "2-digit" }), count: 0 });
        }
        for (const w of importable) {
            const m = out.find(x => x.key === `${w.loggedAt.getFullYear()}-${w.loggedAt.getMonth()}`);
            if (m) m.count++;
        }
        return out;
    }, [importable, from, to]);
    const peak = Math.max(1, ...months.map(m => m.count));
    const preview = [...importable].sort((a, b) => b.loggedAt.getTime() - a.loggedAt.getTime())[0];

    return (
        <div className="imp-step">
            <div className="imp-review">
                <div className="imp-review-main">
                    <Card as="section" aria-label="In this file">
                        <StatGrid stats={[
                            { label: "New workouts", value: importable.length, note: from && to ? [...new Set([fmtDate(from), fmtDate(to)])].join(" to ") : undefined },
                            { label: "Sets", value: sets.toLocaleString("en-GB"), note: `across ${plural(keys.length, "exercise")}` },
                            { label: "New exercises", value: newExercises.length, note: `${matched} matched to yours` },
                            ...(duplicates > 0 ? [{ label: "Already in Bloom", value: duplicates, note: "skipped" }] : []),
                        ]} />
                    </Card>

                    {!!parsed.unusedColumns?.length && (
                        <Card as="div" className="imp-warn">
                            <p className="imp-warn-title"><AlertTriangle size={15} /> {parsed.unusedColumns.length === 1 ? "Column" : "Columns"} Bloom doesn't know</p>
                            <p className="imp-muted">{parsed.unusedColumns.join(", ")}. Rename {parsed.unusedColumns.length === 1 ? "it" : "them"} if the data should come along.</p>
                        </Card>
                    )}

                    {months.length > 1 && (
                        <Card as="div" >
                            <p className="imp-eyebrow">Workouts per month</p>
                            <div className="imp-months" role="img" aria-label="Workouts per month in this import">
                                {months.map(m => (
                                    <div key={m.key} className="imp-month" title={`${m.label}: ${plural(m.count, "workout")}`}>
                                        <span style={{ height: `${(m.count / peak) * 100}%` }} />
                                    </div>
                                ))}
                            </div>
                            <div className="imp-months-axis"><span>{months[0].label}</span><span>{months[months.length - 1].label}</span></div>
                        </Card>
                    )}

                    {fixable.filledReps.sets + fixable.zeroWeights.sets > 0 && (
                        <Card as="div" className="imp-fixes">
                            <p className="imp-eyebrow">Missing values</p>
                            <Checkbox checked={fixes.fillReps} onChange={e => setFixes({ ...fixes, fillReps: e.target.checked })} label={<>
                                Fill in missing reps with your usual reps
                                {fixable.filledReps.sets > 0 && <small> · {plural(fixable.filledReps.sets, "set")} in {plural(fixable.filledReps.workouts, "workout")}</small>}
                            </>} />
                            <Checkbox checked={fixes.zeroWeight} onChange={e => setFixes({ ...fixes, zeroWeight: e.target.checked })} label={<>
                                Log sets without a weight as bodyweight (0 kg)
                                {fixable.zeroWeights.sets > 0 && <small> · {plural(fixable.zeroWeights.sets, "set")} in {plural(fixable.zeroWeights.workouts, "workout")}</small>}
                            </>} />
                        </Card>
                    )}

                    {(rejected.length > 0 || parsed.warnings.length > 0 || prepared.emptied > 0) && (
                        <Card as="div" className="imp-warn">
                            <p className="imp-warn-title"><AlertTriangle size={15} /> Not imported</p>
                            {rejected.length > 0 && (
                                <details>
                                    <summary>{plural(rejected.length, "workout")} with sets Bloom can't store</summary>
                                    <ul>{rejected.slice(0, 30).map((r, i) => <li key={i}><b>{r.workout.name}</b> ({fmtDate(r.workout.loggedAt)}): {r.problems.join("; ")}</li>)}</ul>
                                </details>
                            )}
                            {prepared.emptied > 0 && <p className="imp-muted small">{plural(prepared.emptied, "workout")} only had skipped exercises.</p>}
                            {parsed.warnings.length > 0 && (
                                <details>
                                    <summary>{plural(parsed.warnings.length, "row")} couldn't be read</summary>
                                    <ul>{parsed.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}</ul>
                                </details>
                            )}
                        </Card>
                    )}

                    {body.fresh.length + body.already > 0 && (
                        <Card as="div" className="imp-body-line">
                            <Scale size={16} aria-hidden />
                            <span>
                                <b>Body log: {plural(body.fresh.length, "new weigh-in")}</b>
                                {body.fresh.some(d => d.bodyFatPct != null) && <> · {body.fresh.filter(d => d.bodyFatPct != null).length} with body fat</>}
                                {body.already > 0 && <small> · {body.already} {body.already === 1 ? "day is" : "days are"} already in your log and stay as they are</small>}
                            </span>
                        </Card>
                    )}

                    {templates + existingTemplates > 0 && (
                        <Card as="div" className="imp-check">
                            <Checkbox checked={withTemplates} onChange={e => setWithTemplates(e.target.checked)}
                                label={<>Also add {plural(templates, "template")}{existingTemplates > 0 && <small> · {existingTemplates} you already have stay as they are</small>}</>} />
                        </Card>
                    )}
                </div>

                {preview && (
                    <Card as="aside" className="imp-preview">
                        <p className="imp-eyebrow">How it will look · most recent workout</p>
                        <h3>{preview.name}</h3>
                        <p className="imp-muted small">{preview.loggedAt.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, {preview.loggedAt.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</p>
                        <ul className="imp-preview-list">
                            {preview.exercises.map((e, i) => {
                                const name = nameFor(e.ref);
                                return (
                                    <li key={i}>
                                        <div className="imp-preview-ex">
                                            <b>{name}</b>
                                            {name.toLowerCase() !== e.ref.name.trim().toLowerCase() && <small>from “{e.ref.name}”</small>}
                                        </div>
                                        <div className="imp-preview-sets">
                                            {e.sets.map((s, j) => (
                                                <span key={j} className={s.marker === "WarmUp" ? "warm" : ""}>
                                                    {s.type === "Cardio" ? `${s.distance ?? "?"} ${String(s.distanceUnit ?? "km").toLowerCase()} · ${(s.duration ?? "").replace(/^00:/, "")}` : `${s.weight ?? "?"} × ${s.reps ?? "?"}`}
                                                </span>
                                            ))}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </Card>
                )}
            </div>

            <div className="imp-footer" role="group" aria-label="Actions">
                <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onBack}>Back</Button>
                {unchecked > 0 && <span className="imp-muted imp-footer-note">{plural(unchecked, "exercise")} not checked</span>}
                <Button variant="primary" disabled={(importable.length === 0 && body.fresh.length === 0) || problems > 0} icon={<Upload aria-hidden />} onClick={onImport}>
                    Import {importable.length ? plural(importable.length, "workout") : plural(body.fresh.length, "weigh-in")}
                </Button>
            </div>
        </div>
    );
}
export default ReviewStep;
