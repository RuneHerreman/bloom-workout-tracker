import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import { searchExercises, peekExercises, type Exercise } from "../exercises/api.ts";
import ExerciseList from "./ExerciseList.tsx";
import { downloadBlob } from "../export/exportData.ts";
import { exampleBlob, exampleCsvGrid, exampleCsvText } from "../export/importData.ts";
import DocsPage, { type DocsSection } from "./DocsPage.tsx";
import { CopyButton, FieldTable, type Field } from "./pieces.tsx";
import {t} from "../../i18n/index.ts";

const CSV_FIELDS: Field[] = [
    { name: "Date", required: true, type: "date", values: <><code>2026-11-02</code>, <code>02/11/2026</code>, <code>02.11.2026</code> {t("or an Excel date")}</>, notes: t("Day the workout happened (your local time). For dates with slashes Bloom works out day/month order from the file; if every date could be either, it asks.") },
    { name: "Time", type: "time", values: <><code>18:30</code> (24 h)</>, notes: t("Start time. Left out: 12:00. Used together with Date and Workout to group rows.") },
    { name: "Workout", required: true, type: "text", values: t("1–200 characters"), notes: t("Rows with the same Date, Time and Workout form one workout.") },
    { name: "Exercise", required: true, type: "text", values: t("An exercise name"), notes: <>{t("Use your own names. Exact matches (ignoring case) are linked automatically; for the rest you choose an exercise or add a new one in the")} <a href="#matching">{t("matching step")}</a>.</> },
    { name: "Exercise type", type: "enum", values: <>Strength, Cardio, Plyometric</>, notes: t("Left out: Cardio when the row has a distance or duration, otherwise Strength. Also used when the exercise has to be created.") },
    { name: "Target muscles", type: "list", values: t("Comma separated, e.g. Chest, Triceps"), notes: t("Only used when the exercise has to be created.") },
    { name: "Set", type: "number or W", values: <>1, 2, 3 … {t("or")} <code>W</code></>, notes: <>{t("Informational: sets are stored in the order of the rows.")} <code>W</code> {t("marks a warm-up when Set type is empty.")}</> },
    { name: "Set type", type: "enum", values: <>{t("Working set (or empty)")}, Warm-up (<code>W</code>), Drop set (<code>D</code>), Failure (<code>F</code>)</>, notes: t("Any capitalisation. Warm-ups don't count as working sets in Insights.") },
    { name: "Reps", type: "integer", values: t("1 or more"), notes: t("Required on Strength and Plyometric sets.") },
    { name: "Weight", type: "decimal", values: <>{t("0 or more")}, <code>82.5</code> {t("or")} <code>82,5</code></>, notes: t("Required on Strength and Plyometric sets. Use 0 for bodyweight.") },
    { name: "Weight unit", type: "enum", values: "Kg, Lbs", notes: t("Left out: the unit in the Weight header, otherwise Kg.") },
    { name: "RIR", type: "integer", values: "0–10", notes: t("Reps in reserve. Optional.") },
    { name: "Distance", type: "decimal", values: t("Greater than 0"), notes: t("Optional. Cardio sets can have a distance, a duration, both or neither.") },
    { name: "Distance unit", type: "enum", values: "Km, Miles", notes: t("Left out: Km.") },
    { name: "Duration", type: "time span", values: <><code>hh:mm:ss</code> {t("or")} <code>mm:ss</code></>, notes: <>{t("Optional. If empty,")} <b>Duration (s)</b> {t("is used.")}</> },
    { name: "Duration (s)", type: "integer", values: t("Seconds"), notes: t("Fallback for Duration.") },
    { name: "Gear", type: "list", values: t("Comma separated"), notes: t("Gear used for the exercise, e.g. shoes, belt.") },
    { name: "Exercise note", type: "text", values: t("Up to 2000 characters"), notes: t("Taken from the exercise's first row.") },
    { name: "Workout note", type: "text", values: t("Up to 2000 characters"), notes: t("Taken from the workout's first row.") },
    { name: "Superset", type: "text", values: <>{t("A letter and a position:")} <code>A1</code>, <code>A2</code>, <code>B1</code> …</>, notes: t("Optional. Neighbouring exercises with the same letter form a superset or circuit, in the order of the positions. Groups of one are ignored.") },
];

const SECTIONS: readonly DocsSection[] = [
    ["overview", "What you can import"],
    ["csv", "Your own spreadsheet"],
    ["matching", "Matching exercises"],
    ["duplicates", "Duplicates"],
    ["errors", "When something is off"],
    ["exercises", "Your exercises"],
];

/** How to bring a file into Bloom. Formats and endpoints for scripts are in `ApiDocsPage`. */
function ImportDocsPage() {
    const [exercises, setExercises] = useState<Exercise[]>(() => peekExercises() ?? []);
    const muscles = muscleList(exercises);

    useEffect(() => {
        searchExercises().then(setExercises).catch(() => null);
    }, []);

    return (
        <DocsPage title={t("Import guide")} sections={SECTIONS} back={{ to: "/import", label: t("Import") }}>
            <section id="overview">
                <SectionHeader title={t("What you can import")} />
                <div className="docs-table-wrap" tabIndex={0} role="region" aria-label={t("File types")}>
                    <table className="docs-table">
                        <thead><tr><th>{t("From")}</th><th>{t("File")}</th><th>{t("What comes in")}</th></tr></thead>
                        <tbody>
                            <tr><td><b>{t("Strong")}</b></td><td><code>.csv</code></td><td>{t("Workouts, sets and notes. Newer exports don't say kg or lb, so Bloom asks. Rest timers are left out.")}</td></tr>
                            <tr><td><b>{t("Hevy")}</b></td><td><code>.csv</code></td><td>{t("Workouts, sets, set types and notes.")}</td></tr>
                            <tr><td><b>{t("FitNotes")}</b></td><td><code>.csv</code></td><td>{t("Sets, cardio and comments. It has no workout names or times, so each day becomes one workout.")}</td></tr>
                            <tr><td><b>{t("MacroFactor")}</b></td><td><code>.xlsx</code></td><td>{t("Food, weigh-ins and expenditure, from the full or the quick export.")}</td></tr>
                            <tr><td><b>{t("A scale or health app")}</b></td><td><code>.csv</code> <code>.xlsx</code></td><td>{t("Your weight, and body fat if it's there: any table with a date and a weight column.")}</td></tr>
                            <tr><td><b>{t("Your own spreadsheet")}</b></td><td><code>.csv</code> <code>.xlsx</code></td><td>{t("Workouts,")}{" "}<a href="#csv">{t("one row per set")}</a>.</td></tr>
                            <tr><td><b>Bloom</b></td><td><code>.json</code></td><td>{t("A backup: workouts, templates, your own exercises, weigh-ins and GPS tracks.")}</td></tr>
                        </tbody>
                    </table>
                </div>
                <p>{t("Bloom shows what will be added before it saves anything. Writing a script instead? See the")}{" "}<Link to="/docs/api">{t("API reference")}</Link>.</p>
            </section>

            <section id="csv">
                <SectionHeader title={t("Your own spreadsheet")} />
                <p>
                    <b>{t("One row per set")}</b>{t(", with a header row. Columns can be in any order, and ones Bloom doesn't know are left out; the review step names them. A unit in the header works too:")}{" "}<code>Weight (kg)</code>, <code>weight_lbs</code>{" "}{t("or")}{" "}<code>Distance (km)</code>{t(". CSV files can use commas or semicolons. From an Excel file Bloom reads the sheet named")}{" "}<code>Sets</code>{t(", or the first one.")}
                </p>
                <FieldTable fields={CSV_FIELDS} />
                <p className="docs-note">
                    {t("Strength and Plyometric sets need")}{" "}<b>{t("Reps")}</b>{" "}{t("and")}{" "}<b>{t("Weight")}</b>{t("; Cardio sets can have a distance, a duration, both or neither. Each set takes the type of the exercise it's matched to. Missing reps can be filled with your usual reps and missing weights logged as bodyweight (you choose in the review step); a workout that still has an incomplete set isn't imported, and the rest of the file is.")}
                </p>
                <h3>{t("Two workouts")}{" "}<span className="docs-actions">
                    <CopyButton text={exampleCsvText()} />
                    <Button size="sm" icon={<Download size={13} />} onClick={() => downloadBlob(exampleBlob("csv"), "bloom-import-example.csv")}>{t("Download")}</Button>
                </span></h3>
                <div className="import-sheet" tabIndex={0} role="region" aria-label={t("Example CSV file, as it opens in Excel")}>
                    <table>
                        <tbody>
                            {exampleCsvGrid().map((row, r) => (
                                <tr key={r} className={r === 0 ? "head" : ""}>
                                    <th scope="row" className="gutter">{r + 1}</th>
                                    {row.map((cell, c) => <td key={c} className={c < 3 && r === 0 ? "required" : ""}>{cell}</td>)}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <h3>{t("Target muscles")}</h3>
                <p>{t("Free text, but these are the ones your exercises use")}{muscles.length ? "" : ` ${t("(loading…)")}`}:</p>
                {muscles.length > 0 && <p className="docs-values">{muscles.map(m => <code key={m}>{m}</code>)}</p>}
            </section>

            <section id="matching">
                <SectionHeader title={t("Matching exercises")} />
                <p>
                    {t("You don't need Bloom's exact names: write exercises the way you always do. After you choose a file, the import shows every exercise name in it, with what it will be linked to:")}
                </p>
                <ol>
                    <li><b>{t("Same name as one of your exercises")}</b>{" "}{t("(ignoring case): linked automatically. You can still change it.")}</li>
                    <li>
                        <b>{t("Anything else needs your decision.")}</b>{" "}{t("Either")}{" "}<b>{t("match it")}</b>{" "}{t("to an exercise you have (search by name; Bloom suggests the closest one, so")}{" "}<code>Bench Pres</code>{" "}{t("suggests Bench Press and")}{" "}<code>DB incline press</code>{" "}{t("suggests Incline Dumbbell Press), or")}{" "}<b>{t("add it as new")}</b>{" "}{t("with a name and a type (Strength, Cardio or Plyometric).")}
                    </li>
                </ol>
                <p>{t("Nothing is saved until you've decided for every name. Several names can be matched to the same exercise, for example")}{" "}<code>Bench</code>{" "}{t("and")}{" "}<code>Flat bench</code>.</p>
                <p className="docs-note">{t("The type you pick for a new exercise is used for the exercise itself; each set keeps what the row contains (reps and weight, or distance and duration).")}</p>
            </section>

            <section id="duplicates">
                <SectionHeader title={t("Duplicates")} />
                <p>{t("A workout is skipped when you already have it, so importing the same file twice never doubles your history:")}</p>
                <ul>
                    <li>{t("you already have a workout with the")}{" "}<b>{t("same name")}</b>{" "}{t("(ignoring case) at the")}{" "}<b>{t("same minute")}</b>{t("; or")}</li>
                    <li>{t("in JSON, its optional")}{" "}<code>id</code>{" "}{t("matches one of your workouts or an earlier import.")}</li>
                </ul>
                <h3>{t("Templates")}</h3>
                <p>{t("Matched by name, ignoring case; ones you already have are left untouched.")}</p>
            </section>

            <section id="errors">
                <SectionHeader title={t("When something is off")} />
                <ul>
                    <li>{t("At most")}{" "}<b>{t("5000 workouts")}</b>{" "}{t("per import.")}</li>
                    <li>{t("A file Bloom can't read is turned down before anything is saved, with the columns it did find.")}</li>
                    <li>{t("Rows without a date, workout or exercise (CSV/Excel), and workouts without a name or date (JSON), are skipped and listed in the preview.")}</li>
                    <li>{t("A workout with an invalid set (for example a Strength set without reps, with the fix switched off) is reported as")}{" "}<i>{t("couldn't be imported")}</i>{" "}{t("with the reason; the other workouts are imported.")}</li>
                    <li>{t("If the import is interrupted, run it again: what was already saved is skipped.")}</li>
                    <li>{t("Changed your mind? Right after importing,")}{" "}<b>{t("Undo this import")}</b>{" "}{t("removes the workouts, templates and new exercises it added.")}</li>
                </ul>
            </section>

            <section id="exercises">
                <SectionHeader title={t("Your exercises")} />
                <p>
                    {t("These are the exercises in your account: Bloom's catalog plus the ones you created. Using these names in your file means everything matches automatically, but it's not required. Download the list to look names up next to your own spreadsheet.")}
                </p>
                <ExerciseList exercises={exercises} />
            </section>
        </DocsPage>
    );
}

function muscleList(exercises: { targetMuscles: string[] }[] | undefined): string[] {
    return [...new Set((exercises ?? []).flatMap(e => e.targetMuscles))].sort();
}

export default ImportDocsPage;
