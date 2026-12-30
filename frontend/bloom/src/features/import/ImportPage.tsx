import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, Check, FileText, Loader2 } from "../../components/icons/index.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import { getImportHistory, getLogsOfEveryKind, importLogs, undoImportBatch, type ImportBatchSummary } from "../logbook/api.ts";
import { createTemplate, getTemplates } from "../templates/api.ts";
import { createCustomExercise, searchExercises } from "../exercises/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import {
    ImportFileError, parseImportFile, planImport, toImportBodies, toTemplateExercises,
    type DateOrder, type ParsedExerciseRef, type ParsedFile,
} from "../export/importData.ts";
import ExercisesStep from "./ExercisesStep.tsx";
import FileStep from "./FileStep.tsx";
import BodyReview from "./BodyReview.tsx";
import ReviewStep from "./ReviewStep.tsx";
import DoneStep, { type Done } from "./DoneStep.tsx";
import MacroFactorReview from "./MacroFactorReview.tsx";
import MacroFactorDone, { type MacroFactorImportDone } from "./MacroFactorDone.tsx";
import { importMacroFactor } from "../food/api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { getBody } from "../body/api.ts";
import { type BodyUnit } from "../export/bodyImport.ts";
import {
    choiceProblem, evidenceByKey, initialChoices, keyOf, prepareWorkouts, timesLogged, type Choice, type Fixes,
} from "./importSession.ts";
import "./import.css";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import {t, tn} from "../../i18n/index.ts";

type Step = "file" | "exercises" | "review" | "importing" | "done";
const STEPS: { id: Step; label: string }[] = [
    { id: "file", label: t("File") },
    { id: "exercises", label: t("Exercises") },
    { id: "review", label: t("Review") },
];

/** A file with only a body log skips matching exercises. */
const BODY_STEPS = STEPS.filter(s => s.id !== "exercises");

function ImportPage() {
    const navigate = useNavigate();
    // From the food page: a MacroFactor export (#68). Hidden, like the rest of nutrition, while the module is off.
    const nutrition = useFeature("nutrition");
    const [params] = useSearchParams();
    const macroFactor = nutrition && params.get("from") === "macrofactor";
    const [mfDone, setMfDone] = useState<MacroFactorImportDone | null>(null);
    const [step, setStep] = useState<Step>("file");
    const [error, setError] = useState<string | null>(null);

    // What's already in the account, for matching and duplicate checks.
    const [catalog, setCatalog] = useState<Exercise[]>([]);
    const [logs, setLogs] = useState<LoggedWorkout[]>([]);
    const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
    const [bodyDates, setBodyDates] = useState<Set<string>>(new Set());
    const loadBody = () => getBody().then(b => setBodyDates(new Set(b.map(e => e.date)))).catch(() => setBodyDates(new Set()));
    useEffect(() => {
        loadBody();
        Promise.all([searchExercises(), getLogsOfEveryKind(), getTemplates()])
            .then(([c, l, one]) => { setCatalog(c); setLogs(l); setTemplates(one); })
            .catch(() => setError(t("Couldn't load your account. Check your connection and reload the page.")));
    }, []);

    const [file, setFile] = useState<File | null>(null);
    const [parsed, setParsed] = useState<ParsedFile | null>(null);
    const [dateConfirmed, setDateConfirmed] = useState(false);
    const [unitConfirmed, setUnitConfirmed] = useState(false);
    const [bodyUnit, setBodyUnit] = useState<BodyUnit | undefined>(undefined);
    const [dateOrder, setDateOrder] = useState<DateOrder | undefined>(undefined);
    const [choices, setChoices] = useState<Map<string, Choice>>(new Map());
    const [withTemplates, setWithTemplates] = useState(true);
    const [fixes, setFixes] = useState<Fixes>({ fillReps: true, zeroWeight: true });
    const [progress, setProgress] = useState("");
    const [done, setDone] = useState<Done | null>(null);
    const [history, setHistory] = useState<ImportBatchSummary[] | null>(null);
    const loadHistory = () => getImportHistory().then(setHistory).catch(() => setHistory([]));
    useEffect(() => { loadHistory(); }, []);

    async function undoFromHistory(id: string) {
        setError(null);
        try {
            await undoImportBatch(id);
            // Reload what the page matches against, since workouts and exercises were removed.
            const [c, l, one] = await Promise.all([searchExercises(), getLogsOfEveryKind(), getTemplates()]);
            setCatalog(c); setLogs(l); setTemplates(one);
            await loadBody();
        } catch {
            setError(t("Couldn't undo that import. Try again."));
        }
        await loadHistory();
    }

    const plan = useMemo(() => (parsed ? planImport(parsed, catalog, logs, templates) : null), [parsed, catalog, logs, templates]);
    const bodyOnly = !!parsed && parsed.workouts.length === 0 && parsed.templates.length === 0;
    const mf = parsed?.macroFactor ?? null;
    // Days already in the body log keep what's there; only new days are sent.
    const bodyPlan = useMemo(() => {
        const days = parsed?.body ?? [];
        const fresh = days.filter(d => !bodyDates.has(d.date));
        return { fresh, already: days.length - fresh.length };
    }, [parsed, bodyDates]);

    const usedTemplates = useMemo(() => (withTemplates ? plan?.newTemplates ?? [] : []), [withTemplates, plan]);
    // Every new workout is matched, including ones that only import after a fix.
    const evidence = useMemo(() => evidenceByKey(plan?.newWorkouts ?? [], usedTemplates), [plan, usedTemplates]);
    const keys = useMemo(() => [...evidence.keys()], [evidence]);
    const logged = useMemo(() => timesLogged(logs), [logs]);
    const prepared = useMemo(() => prepareWorkouts(plan?.newWorkouts ?? [], choices, catalog, logs, fixes), [plan, choices, catalog, logs, fixes]);
    const importable = prepared.ok;
    // What the fixes would touch, whether or not they're switched on (so the toggles stay visible).
    const fixable = useMemo(() => prepareWorkouts(plan?.newWorkouts ?? [], choices, catalog, logs, { fillReps: true, zeroWeight: true }), [plan, choices, catalog, logs]);

    async function read(f: File, order?: DateOrder, unit?: BodyUnit) {
        setError(null);
        try {
            const p = await parseImportFile(f, { dateOrder: order, bodyUnit: unit, expect: macroFactor ? "macrofactor" : undefined });
            if (p.macroFactor && !nutrition) {
                throw new ImportFileError(t("This is a MacroFactor export. Turn on Nutrition in your settings to import it."));
            }
            if (p.workouts.length === 0 && p.templates.length === 0 && p.body.length === 0 && !p.macroFactor) {
                throw new ImportFileError(t("No workouts, templates or weigh-ins found in this file."));
            }
            const pl = planImport(p, catalog, logs, templates);
            setFile(f);
            setParsed(p);
            setDateOrder(order);
            setBodyUnit(unit);
            setChoices(initialChoices(pl, catalog));
            // A file without a single weight more likely has a column Bloom missed than only bodyweight sets: don't decide that for them.
            setFixes({ fillReps: true, zeroWeight: p.workouts.some(w => w.exercises.some(e => e.sets.some(x => x.type !== "Cardio" && x.weight != null))) });
            const datesOk = !!order || !p.dateOrder.ambiguous;
            const unitOk = !!unit || !p.bodyUnit?.ambiguous;
            setDateConfirmed(datesOk);
            setUnitConfirmed(unitOk);
            if (datesOk && unitOk) setStep(p.workouts.length === 0 && p.templates.length === 0 ? "review" : "exercises");
        } catch (e) {
            setError(e instanceof ImportFileError ? e.message : e instanceof Error && e.message ? e.message : t("Couldn't read this file."));
        }
    }

    function reset() {
        setFile(null); setParsed(null); setChoices(new Map()); setDone(null); setMfDone(null); setError(null); setStep("file");
        setDateOrder(undefined); setBodyUnit(undefined);
        loadHistory();
        loadBody();
    }

    async function run() {
        if (!parsed || !plan) return;
        setStep("importing");
        setError(null);
        const exerciseIds: string[] = [];
        const templateIds: string[] = [];
        try {
            setProgress(t("Adding new exercises"));
            const ids = new Map<string, string>();
            // Only exercises that end up in what's imported (not ones in skipped or rejected workouts).
            const used = new Set([...importable, ...usedTemplates].flatMap(w => w.exercises.map(e => keyOf(e.ref.name))));
            for (const key of keys) {
                if (!used.has(key)) continue;
                const d = choices.get(key)!.decision;
                if (d.kind === "skip") continue;
                if (d.kind === "existing") { ids.set(key, d.exerciseId!); continue; }
                const made = await createCustomExercise({ name: d.name.trim(), description: t("Imported from {fileName}", { fileName: parsed.fileName }), type: d.type, targetMuscles: d.muscles, bodyweightShare: d.bodyweightShare ?? null });
                ids.set(key, made.id);
                exerciseIds.push(made.id);
            }
            const idFor = (ref: ParsedExerciseRef) => ids.get(keyOf(ref.name))!;

            // Templates before workouts, so the import's history entry can include them.
            if (usedTemplates.length) {
                setProgress(t("Adding templates"));
                for (const one of usedTemplates) {
                    const kept = { ...one, exercises: one.exercises.filter(e => choices.get(keyOf(e.ref.name))?.decision.kind !== "skip") };
                    templateIds.push(await createTemplate(one.name, toTemplateExercises(kept, idFor)));
                }
            }

            setProgress(importable.length
                ? t("Importing {value}{value2}", { value: tn(importable.length, "{count} workout", "{count} workouts"), value2: bodyPlan.fresh.length ? t(" and {value}", { value: tn(bodyPlan.fresh.length, "{count} weigh-in", "{count} weigh-ins") }) : "" })
                : t("Importing {value}", { value: tn(bodyPlan.fresh.length, "{count} weigh-in", "{count} weigh-ins") }));
            const result = await importLogs(toImportBodies(importable, idFor), {
                fileName: parsed.fileName, createdExerciseIds: exerciseIds, createdTemplateIds: templateIds,
                body: bodyPlan.fresh,
            });
            setDone({ result, templateIds, exerciseIds, undone: false });
            setStep("done");
        } catch {
            setError(t("The import was interrupted. Try again: workouts and exercises that were already saved are skipped or matched by name."));
            setStep("review");
        }
    }

    async function runMacroFactor() {
        if (!parsed?.macroFactor) return;
        const m = parsed.macroFactor;
        setStep("importing");
        setError(null);
        setProgress(m.food.length ? t("Importing {value} days of food", { value: m.food.length.toLocaleString("en-GB") }) : t("Importing your MacroFactor data"));
        try {
            const result = await importMacroFactor({ fileName: parsed.fileName, food: m.food, weights: m.weights, expenditure: m.expenditure });
            setMfDone({ result, undone: false });
            setStep("done");
        } catch (e) {
            const message = (e as { error?: string } | null)?.error;
            setError(message ?? t("The import was interrupted. Try again: importing the same export twice doesn't add anything twice."));
            setStep("review");
        }
    }

    async function undoMacroFactor() {
        if (!mfDone?.result.batchId) return;
        setStep("importing");
        setProgress(t("Removing the imported food and weigh-ins"));
        try {
            await undoImportBatch(mfDone.result.batchId);
            setMfDone({ ...mfDone, undone: true });
        } catch {
            setError(t("Couldn't undo everything. Try again; what was already removed stays removed."));
        }
        setStep("done");
    }

    async function undo() {
        if (!done) return;
        setStep("importing");
        setProgress(t("Removing the imported workouts"));
        try {
            if (done.result.batchId) await undoImportBatch(done.result.batchId);
            setDone({ ...done, undone: true });
        } catch {
            setError(t("Couldn't undo everything. Try again; what was already removed stays removed."));
        }
        setStep("done");
    }

    const steps = bodyOnly ? BODY_STEPS : STEPS;
    const stepIndex = steps.findIndex(s => s.id === step);

    return (
        <div className="imp">
            <HeaderComponent
                title={macroFactor ? t("Import from MacroFactor") : t("Import")}
                action={<Button variant="soft" to="/docs/import" newTab icon={<BookOpen aria-hidden />}>{t("Import guide")}</Button>}
            />

            <div className="page-body">
                {step !== "done" && step !== "importing" && (
                    <ol className="imp-stepper" aria-label={t("Steps")}>
                        {steps.map((s, i) => (
                            <li key={s.id} className={i < stepIndex ? "past" : i === stepIndex ? "current" : ""} aria-current={i === stepIndex ? "step" : undefined}>
                                <span className="imp-step-dot">{i < stepIndex ? <Check size={12} /> : i + 1}</span>
                                {s.label}
                            </li>
                        ))}
                        {parsed && <li className="imp-stepper-file"><FileText size={14} /> {parsed.fileName}</li>}
                    </ol>
                )}

                {error && <div className="error-banner">{error}</div>}

                {step === "file" && (
                    <FileStep
                        history={history}
                        onUndoHistory={undoFromHistory}
                        ready={catalog.length > 0}
                        parsed={parsed && (!dateConfirmed || !unitConfirmed) ? parsed : null}
                        question={!dateConfirmed ? "date" : "unit"}
                        onFile={f => read(f)}
                        onDateOrder={order => file && read(file, order, bodyUnit)}
                        onUnit={unit => file && read(file, dateOrder, unit)}
                        onCancel={reset}
                        macroFactor={macroFactor}
                        nutrition={nutrition}
                    />
                )}

                {step === "exercises" && plan && (
                    keys.length === 0 ? (
                        <Card as="div" className="imp-center">
                            <p>{plan.newWorkouts.length === 0 ? t("Everything in this file is already in your account.") : t("No exercises to match.")}</p>
                            <div className="imp-row">
                                <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={reset}>{t("Choose another file")}</Button>
                                {plan.newWorkouts.length > 0 && <Button variant="primary" iconEnd={<ArrowRight aria-hidden />} onClick={() => setStep("review")}>{t("Review import")}</Button>}
                            </div>
                        </Card>
                    ) : (
                        <ExercisesStep
                            keys={keys}
                            evidence={evidence}
                            choices={choices}
                            catalog={catalog}
                            logged={logged}
                            onChoose={(k, c) => setChoices(prev => new Map(prev).set(k, c))}
                            onBulk={updates => setChoices(prev => { const n = new Map(prev); for (const [k, c] of updates) n.set(k, c); return n; })}
                            onBack={reset}
                            onNext={() => setStep("review")}
                        />
                    )
                )}

                {step === "review" && parsed && mf && (
                    <MacroFactorReview mf={mf} onBack={reset} onImport={runMacroFactor} />
                )}

                {step === "review" && plan && parsed && bodyOnly && !mf && (
                    <BodyReview parsed={parsed} fresh={bodyPlan.fresh} already={bodyPlan.already} onBack={reset} onImport={run} />
                )}

                {step === "review" && plan && parsed && !bodyOnly && (
                    <ReviewStep
                        parsed={parsed}
                        prepared={prepared}
                        fixable={fixable}
                        fixes={fixes}
                        setFixes={setFixes}
                        duplicates={plan.duplicateWorkouts}
                        templates={plan.newTemplates.length}
                        existingTemplates={plan.existingTemplates}
                        withTemplates={withTemplates}
                        setWithTemplates={setWithTemplates}
                        keys={keys}
                        choices={choices}
                        catalog={catalog}
                        problems={keys.filter(k => choiceProblem(choices.get(k), new Set(catalog.map(e => e.name.toLowerCase())), new Set())).length}
                        body={bodyPlan}
                        onBack={() => setStep("exercises")}
                        onImport={run}
                    />
                )}

                {step === "importing" && (
                    <Card as="div" className="imp-center" role="status">
                        <Loader2 size={28} className="imp-spin" />
                        <p>{progress}…</p>
                        <p className="imp-muted small">{t("Keep this page open.")}</p>
                    </Card>
                )}

                {step === "done" && mfDone && (
                    <MacroFactorDone done={mfDone} onUndo={undoMacroFactor} onAgain={reset} onOpen={path => navigate(path)} />
                )}

                {step === "done" && done && (
                    <DoneStep done={done} onUndo={undo} onAgain={reset} onOpen={path => navigate(path)} />
                )}
            </div>
        </div>
    );
}

export default ImportPage;
