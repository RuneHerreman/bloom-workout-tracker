import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import { searchExercises, peekExercises, type Exercise } from "../exercises/api.ts";
import ExerciseList from "./ExerciseList.tsx";
import { downloadBlob } from "../export/exportData.ts";
import { exampleBlob, exampleCsvGrid, exampleCsvText } from "../export/importData.ts";
import DocsPage, { type DocsSection } from "./DocsPage.tsx";
import { CopyButton, FieldTable, type Field } from "./pieces.tsx";

const CSV_FIELDS: Field[] = [
    { name: "Date", required: true, type: "date", values: <><code>2026-11-02</code>, <code>02/11/2026</code>, <code>02.11.2026</code>, or an Excel date</>, notes: "Day the workout happened (your local time). For dates with slashes Bloom works out day/month order from the file; if every date could be either, it asks." },
    { name: "Time", type: "time", values: <><code>18:30</code> (24 h)</>, notes: "Start time. Left out: 12:00. Used together with Date and Workout to group rows." },
    { name: "Workout", required: true, type: "text", values: "1–200 characters", notes: "Rows with the same Date, Time and Workout form one workout." },
    { name: "Exercise", required: true, type: "text", values: "An exercise name", notes: <>Use your own names. Exact matches (ignoring case) are linked automatically; for the rest you choose an exercise or add a new one in the <a href="#matching">matching step</a>.</> },
    { name: "Exercise type", type: "enum", values: <>Strength, Cardio, Plyometric</>, notes: "Left out: Cardio when the row has a distance or duration, otherwise Strength. Also used when the exercise has to be created." },
    { name: "Target muscles", type: "list", values: "Comma separated, e.g. Chest, Triceps", notes: "Only used when the exercise has to be created." },
    { name: "Set", type: "number or W", values: <>1, 2, 3 … or <code>W</code></>, notes: <>Informational: sets are stored in the order of the rows. <code>W</code> marks a warm-up when Set type is empty.</> },
    { name: "Set type", type: "enum", values: <>Working set (or empty), Warm-up (<code>W</code>), Drop set (<code>D</code>), Failure (<code>F</code>)</>, notes: "Any capitalisation. Warm-ups don't count as working sets in Insights." },
    { name: "Reps", type: "integer", values: "1 or more", notes: "Required on Strength and Plyometric sets." },
    { name: "Weight", type: "decimal", values: <>0 or more, <code>82.5</code> or <code>82,5</code></>, notes: "Required on Strength and Plyometric sets. Use 0 for bodyweight." },
    { name: "Weight unit", type: "enum", values: "Kg, Lbs", notes: "Left out: the unit in the Weight header, otherwise Kg." },
    { name: "RIR", type: "integer", values: "0–10", notes: "Reps in reserve. Optional." },
    { name: "Distance", type: "decimal", values: "Greater than 0", notes: "Optional. Cardio sets can have a distance, a duration, both or neither." },
    { name: "Distance unit", type: "enum", values: "Km, Miles", notes: "Left out: Km." },
    { name: "Duration", type: "time span", values: <><code>hh:mm:ss</code> or <code>mm:ss</code></>, notes: <>Optional. If empty, <b>Duration (s)</b> is used.</> },
    { name: "Duration (s)", type: "integer", values: "Seconds", notes: "Fallback for Duration." },
    { name: "Gear", type: "list", values: "Comma separated", notes: "Gear used for the exercise, e.g. shoes, belt." },
    { name: "Exercise note", type: "text", values: "Up to 2000 characters", notes: "Taken from the exercise's first row." },
    { name: "Workout note", type: "text", values: "Up to 2000 characters", notes: "Taken from the workout's first row." },
    { name: "Superset", type: "text", values: <>A letter and a position: <code>A1</code>, <code>A2</code>, <code>B1</code> …</>, notes: "Optional. Neighbouring exercises with the same letter form a superset or circuit, in the order of the positions. Groups of one are ignored." },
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
        <DocsPage title="Import guide" sections={SECTIONS} back={{ to: "/import", label: "Import" }}>
            <section id="overview">
                <SectionHeader title="What you can import" />
                <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="File types">
                    <table className="docs-table">
                        <thead><tr><th>From</th><th>File</th><th>What comes in</th></tr></thead>
                        <tbody>
                            <tr><td><b>Strong</b></td><td><code>.csv</code></td><td>Workouts, sets and notes. Newer exports don't say kg or lb, so Bloom asks. Rest timers are left out.</td></tr>
                            <tr><td><b>Hevy</b></td><td><code>.csv</code></td><td>Workouts, sets, set types and notes.</td></tr>
                            <tr><td><b>FitNotes</b></td><td><code>.csv</code></td><td>Sets, cardio and comments. It has no workout names or times, so each day becomes one workout.</td></tr>
                            <tr><td><b>MacroFactor</b></td><td><code>.xlsx</code></td><td>Food, weigh-ins and expenditure, from the full or the quick export.</td></tr>
                            <tr><td><b>A scale or health app</b></td><td><code>.csv</code> <code>.xlsx</code></td><td>Your weight, and body fat if it's there: any table with a date and a weight column.</td></tr>
                            <tr><td><b>Your own spreadsheet</b></td><td><code>.csv</code> <code>.xlsx</code></td><td>Workouts, <a href="#csv">one row per set</a>.</td></tr>
                            <tr><td><b>Bloom</b></td><td><code>.json</code></td><td>A backup: workouts, templates, your own exercises, weigh-ins and GPS tracks.</td></tr>
                        </tbody>
                    </table>
                </div>
                <p>Bloom shows what will be added before it saves anything. Writing a script instead? See the <Link to="/docs/api">API reference</Link>.</p>
            </section>

            <section id="csv">
                <SectionHeader title="Your own spreadsheet" />
                <p>
                    <b>One row per set</b>, with a header row. Columns can be in any order, and ones Bloom doesn't know are left out; the review step names them.
                    A unit in the header works too: <code>Weight (kg)</code>, <code>weight_lbs</code> or <code>Distance (km)</code>. CSV files can use commas or semicolons.
                    From an Excel file Bloom reads the sheet named <code>Sets</code>, or the first one.
                </p>
                <FieldTable fields={CSV_FIELDS} />
                <p className="docs-note">
                    Strength and Plyometric sets need <b>Reps</b> and <b>Weight</b>; Cardio sets can have a distance, a duration, both or neither.
                    Each set takes the type of the exercise it's matched to. Missing reps can be filled with your usual reps and missing weights logged as
                    bodyweight (you choose in the review step); a workout that still has an incomplete set isn't imported, and the rest of the file is.
                </p>
                <h3>Two workouts <span className="docs-actions">
                    <CopyButton text={exampleCsvText()} />
                    <Button size="sm" icon={<Download size={13} />} onClick={() => downloadBlob(exampleBlob("csv"), "bloom-import-example.csv")}>Download</Button>
                </span></h3>
                <div className="import-sheet" tabIndex={0} role="region" aria-label="Example CSV file, as it opens in Excel">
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
                <h3>Target muscles</h3>
                <p>Free text, but these are the ones your exercises use{muscles.length ? "" : " (loading…)"}:</p>
                {muscles.length > 0 && <p className="docs-values">{muscles.map(m => <code key={m}>{m}</code>)}</p>}
            </section>

            <section id="matching">
                <SectionHeader title="Matching exercises" />
                <p>
                    You don't need Bloom's exact names: write exercises the way you always do. After you choose a file, the import shows every
                    exercise name in it, with what it will be linked to:
                </p>
                <ol>
                    <li><b>Same name as one of your exercises</b> (ignoring case): linked automatically. You can still change it.</li>
                    <li>
                        <b>Anything else needs your decision.</b> Either <b>match it</b> to an exercise you have (search by name; Bloom suggests the closest one,
                        so <code>Bench Pres</code> suggests Bench Press and <code>DB incline press</code> suggests Incline Dumbbell Press), or <b>add it as new</b> with
                        a name and a type (Strength, Cardio or Plyometric).
                    </li>
                </ol>
                <p>Nothing is saved until you've decided for every name. Several names can be matched to the same exercise, for example <code>Bench</code> and <code>Flat bench</code>.</p>
                <p className="docs-note">The type you pick for a new exercise is used for the exercise itself; each set keeps what the row contains (reps and weight, or distance and duration).</p>
            </section>

            <section id="duplicates">
                <SectionHeader title="Duplicates" />
                <p>A workout is skipped when you already have it, so importing the same file twice never doubles your history:</p>
                <ul>
                    <li>you already have a workout with the <b>same name</b> (ignoring case) at the <b>same minute</b>; or</li>
                    <li>in JSON, its optional <code>id</code> matches one of your workouts or an earlier import.</li>
                </ul>
                <h3>Templates</h3>
                <p>Matched by name, ignoring case; ones you already have are left untouched.</p>
            </section>

            <section id="errors">
                <SectionHeader title="When something is off" />
                <ul>
                    <li>At most <b>5000 workouts</b> per import.</li>
                    <li>A file Bloom can't read is turned down before anything is saved, with the columns it did find.</li>
                    <li>Rows without a date, workout or exercise (CSV/Excel), and workouts without a name or date (JSON), are skipped and listed in the preview.</li>
                    <li>A workout with an invalid set (for example a Strength set without reps, with the fix switched off) is reported as <i>couldn't be imported</i> with the reason; the other workouts are imported.</li>
                    <li>If the import is interrupted, run it again: what was already saved is skipped.</li>
                    <li>Changed your mind? Right after importing, <b>Undo this import</b> removes the workouts, templates and new exercises it added.</li>
                </ul>
            </section>

            <section id="exercises">
                <SectionHeader title="Your exercises" />
                <p>
                    These are the exercises in your account: Bloom's catalog plus the ones you created. Using these names in your file means everything
                    matches automatically, but it's not required. Download the list to look names up next to your own spreadsheet.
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
