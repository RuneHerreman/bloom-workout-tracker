import { useMemo } from "react";
import { AlertTriangle, Upload, ArrowLeft, Scale } from "../../components/icons/index.tsx";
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
import {t, tn} from "../../i18n/index.ts";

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
                    <Card as="section" aria-label={t("In this file")}>
                        <StatGrid stats={[
                            { label: t("New workouts"), value: importable.length, note: from && to ? [...new Set([fmtDate(from), fmtDate(to)])].join(" to ") : undefined },
                            { label: t("Sets"), value: sets.toLocaleString("en-GB"), note: t("across {value}", { value: tn(keys.length, "{count} exercise", "{count} exercises") }) },
                            { label: t("New exercises"), value: newExercises.length, note: t("{matched} matched to yours", { matched }) },
                            ...(duplicates > 0 ? [{ label: t("Already in Bloom"), value: duplicates, note: "skipped" }] : []),
                        ]} />
                    </Card>

                    {!!parsed.unusedColumns?.length && (
                        <Card as="div" className="imp-warn">
                            <p className="imp-warn-title"><AlertTriangle size={15} /> {parsed.unusedColumns.length === 1 ? t("Column") : t("Columns")}{" "}{t("Bloom doesn't know")}</p>
                            <p className="imp-muted">{tn(parsed.unusedColumns.length, "{columns}. Rename it if the data should come along.", "{columns}. Rename them if the data should come along.").replace("{columns}", parsed.unusedColumns.join(", "))}</p>
                        </Card>
                    )}

                    {months.length > 1 && (
                        <Card as="div" >
                            <p className="imp-eyebrow">{t("Workouts per month")}</p>
                            <div className="imp-months" role="img" aria-label={t("Workouts per month in this import")}>
                                {months.map(m => (
                                    <div key={m.key} className="imp-month" title={`${m.label}: ${tn(m.count, "{count} workout", "{count} workouts")}`}>
                                        <span style={{ height: `${(m.count / peak) * 100}%` }} />
                                    </div>
                                ))}
                            </div>
                            <div className="imp-months-axis"><span>{months[0].label}</span><span>{months[months.length - 1].label}</span></div>
                        </Card>
                    )}

                    {fixable.filledReps.sets + fixable.zeroWeights.sets > 0 && (
                        <Card as="div" className="imp-fixes">
                            <p className="imp-eyebrow">{t("Missing values")}</p>
                            <Checkbox checked={fixes.fillReps} onChange={e => setFixes({ ...fixes, fillReps: e.target.checked })} label={<>
                                {t("Fill in missing reps with your usual reps")}
                                {fixable.filledReps.sets > 0 && <small>{" "}{t("· {value} in {value2}", { value: tn(fixable.filledReps.sets, "{count} set", "{count} sets"), value2: tn(fixable.filledReps.workouts, "{count} workout", "{count} workouts") })}</small>}
                            </>} />
                            <Checkbox checked={fixes.zeroWeight} onChange={e => setFixes({ ...fixes, zeroWeight: e.target.checked })} label={<>
                                {t("Log sets without a weight as bodyweight (0 kg)")}
                                {fixable.zeroWeights.sets > 0 && <small>{" "}{t("· {value} in {value2}", { value: tn(fixable.zeroWeights.sets, "{count} set", "{count} sets"), value2: tn(fixable.zeroWeights.workouts, "{count} workout", "{count} workouts") })}</small>}
                            </>} />
                        </Card>
                    )}

                    {(rejected.length > 0 || parsed.warnings.length > 0 || prepared.emptied > 0) && (
                        <Card as="div" className="imp-warn">
                            <p className="imp-warn-title"><AlertTriangle size={15} />{" "}{t("Not imported")}</p>
                            {rejected.length > 0 && (
                                <details>
                                    <summary>{t("{value} with sets Bloom can't store", { value: tn(rejected.length, "{count} workout", "{count} workouts") })}</summary>
                                    <ul>{rejected.slice(0, 30).map((r, i) => <li key={i}><b>{r.workout.name}</b> ({fmtDate(r.workout.loggedAt)}): {r.problems.join("; ")}</li>)}</ul>
                                </details>
                            )}
                            {prepared.emptied > 0 && <p className="imp-muted small">{t("{value} only had skipped exercises.", { value: tn(prepared.emptied, "{count} workout", "{count} workouts") })}</p>}
                            {parsed.warnings.length > 0 && (
                                <details>
                                    <summary>{t("{value} couldn't be read", { value: tn(parsed.warnings.length, "{count} row", "{count} rows") })}</summary>
                                    <ul>{parsed.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}</ul>
                                </details>
                            )}
                        </Card>
                    )}

                    {body.fresh.length + body.already > 0 && (
                        <Card as="div" className="imp-body-line">
                            <Scale size={16} aria-hidden />
                            <span>
                                <b>{t("Body log: {value}", { value: tn(body.fresh.length, "{count} new weigh-in", "{count} new weigh-ins") })}</b>
                                {body.fresh.some(d => d.bodyFatPct != null) && <>{" "}{t("· {count} with body fat", { count: body.fresh.filter(d => d.bodyFatPct != null).length })}</>}
                                {body.already > 0 && <small> · {body.already} {body.already === 1 ? t("day is") : t("days are")}{" "}{t("already in your log and stay as they are")}</small>}
                            </span>
                        </Card>
                    )}

                    {templates + existingTemplates > 0 && (
                        <Card as="div" className="imp-check">
                            <Checkbox checked={withTemplates} onChange={e => setWithTemplates(e.target.checked)}
                                label={<>{t("Also add {value}", { value: tn(templates, "{count} template", "{count} templates") })}{existingTemplates > 0 && <small>{" "}{t("· {existingTemplates} you already have stay as they are", { existingTemplates })}</small>}</>} />
                        </Card>
                    )}
                </div>

                {preview && (
                    <Card as="aside" className="imp-preview">
                        <p className="imp-eyebrow">{t("How it will look · most recent workout")}</p>
                        <h3>{preview.name}</h3>
                        <p className="imp-muted small">{preview.loggedAt.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, {preview.loggedAt.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</p>
                        <ul className="imp-preview-list">
                            {preview.exercises.map((e, i) => {
                                const name = nameFor(e.ref);
                                return (
                                    <li key={i}>
                                        <div className="imp-preview-ex">
                                            <b>{name}</b>
                                            {name.toLowerCase() !== e.ref.name.trim().toLowerCase() && <small>{t("from “{name}”", { name: e.ref.name })}</small>}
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

            <div className="imp-footer" role="group" aria-label={t("Actions")}>
                <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onBack}>{t("Back")}</Button>
                {unchecked > 0 && <span className="imp-muted imp-footer-note">{t("{value} not checked", { value: tn(unchecked, "{count} exercise", "{count} exercises") })}</span>}
                <Button variant="primary" disabled={(importable.length === 0 && body.fresh.length === 0) || problems > 0} icon={<Upload aria-hidden />} onClick={onImport}>
                    {t("Import")}{" "}{importable.length ? tn(importable.length, "{count} workout", "{count} workouts") : tn(body.fresh.length, "{count} weigh-in", "{count} weigh-ins")}
                </Button>
            </div>
        </div>
    );
}
export default ReviewStep;
