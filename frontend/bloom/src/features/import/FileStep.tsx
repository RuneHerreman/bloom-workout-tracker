import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Scale, ArrowLeft, Calendar, Upload, FileText, FileSpreadsheet, Braces, Download, BookOpen, Utensils } from "lucide-react";
import type { ImportBatchSummary } from "../logbook/api.ts";
import { LB, type BodyUnit } from "../export/bodyImport.ts";
import type { DateOrder, ParsedFile } from "../export/importData.ts";
import { downloadBlob } from "../export/exportData.ts";
import { exampleBlob } from "../export/importData.ts";
import ImportHistory from "./ImportHistory.tsx";
import "./import.css";

const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });


// ── Step 1: file ──────────────────────────────────────────────────────────────

function FileStep({ history, onUndoHistory, ready, parsed, question, onFile, onDateOrder, onUnit, onCancel, macroFactor = false, nutrition = true }: {
    history: ImportBatchSummary[] | null;
    onUndoHistory: (id: string) => Promise<void>;
    ready: boolean;
    parsed: ParsedFile | null;
    question: "date" | "unit";
    onFile: (f: File) => void;
    onDateOrder: (o: DateOrder) => void;
    onUnit: (u: BodyUnit) => void;
    onCancel: () => void;
    /** Opened from the food page for a MacroFactor export. */
    macroFactor?: boolean;
    /** Nutrition is on: MacroFactor exports are mentioned. */
    nutrition?: boolean;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);

    if (parsed && question === "unit" && parsed.bodyUnit) {
        // The weight column has no unit and the values fit both kg and lb.
        const m = parsed.bodyUnit.median;
        const fmt = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
        return (
            <div className="imp-card imp-question">
                <Scale size={22} className="imp-question-icon" />
                <div>
                    <h2>Are these weights in kilograms or pounds?</h2>
                    <p className="imp-muted">The weight column in <b>{parsed.fileName}</b> has no unit, and a typical value of <code>{fmt(m)}</code> could be either.</p>
                    <div className="imp-options">
                        <button type="button" className="imp-option" onClick={() => onUnit("kg")}>
                            <b>{fmt(m)} kg</b><span>Kilograms</span>
                        </button>
                        <button type="button" className="imp-option" onClick={() => onUnit("lb")}>
                            <b>{fmt(m)} lb = {fmt(m * LB)} kg</b><span>Pounds</span>
                        </button>
                    </div>
                    <button type="button" className="imp-btn ghost" onClick={onCancel}><ArrowLeft size={15} /> Choose another file</button>
                </div>
            </div>
        );
    }

    if (parsed) {
        // Dates like 02/11/2026 could be either order and nothing in the file decides it.
        const sample = parsed.dateOrder.sample ?? "02/11/2026";
        const [a, b, y] = sample.split(/[/.-]/).map(Number);
        const asDate = (d: number, m: number) => fmtDate(new Date(y, m - 1, d));
        return (
            <div className="imp-card imp-question">
                <Calendar size={22} className="imp-question-icon" />
                <div>
                    <h2>How are dates written in this file?</h2>
                    <p className="imp-muted">Every date in <b>{parsed.fileName}</b> would make sense either way, so tell Bloom how to read <code>{sample}</code>.</p>
                    <div className="imp-options">
                        <button type="button" className="imp-option" onClick={() => onDateOrder("dmy")}>
                            <b>{asDate(a, b)}</b><span>Day first (DD/MM/YYYY)</span>
                        </button>
                        <button type="button" className="imp-option" onClick={() => onDateOrder("mdy")}>
                            <b>{asDate(b, a)}</b><span>Month first (MM/DD/YYYY)</span>
                        </button>
                    </div>
                    <button type="button" className="imp-btn ghost" onClick={onCancel}><ArrowLeft size={15} /> Choose another file</button>
                </div>
            </div>
        );
    }

    return (
        <div className="imp-file">
            <div
                className={`imp-drop${dragging ? " dragging" : ""}`}
                onDragOver={e => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); }}
            >
                <span className="imp-drop-icon"><Upload size={26} /></span>
                <h2>{macroFactor ? "Drop your MacroFactor export here" : "Drop your file here"}</h2>
                <p className="imp-muted">{macroFactor
                    ? "The .xlsx file MacroFactor made: its food log, or its quick export for weigh-ins and expenditure."
                    : "Your own spreadsheet, another app's export, a scale's weight log, or a Bloom backup."}</p>
                <button type="button" className="imp-btn primary" disabled={!ready} onClick={() => input.current?.click()}>
                    {ready ? "Choose file" : "Loading your account…"}
                </button>
                <input ref={input} type="file" accept=".csv,.xlsx,.json" hidden onChange={e => { if (e.target.files?.[0]) onFile(e.target.files[0]); e.target.value = ""; }} />
            </div>

            {macroFactor ? (
                <div className="imp-formats">
                    <div className="imp-format">
                        <Utensils size={18} />
                        <b>Food log</b>
                        <p>In MacroFactor: <b>More → Data management → Data export → Granular</b>, then the food log. Every food, with its time and amount.</p>
                    </div>
                    <div className="imp-format">
                        <Scale size={18} />
                        <b>Quick export</b>
                        <p>The <b>Quick export</b> on the same screen has your scale weights and MacroFactor's expenditure. Import it too, in any order.</p>
                    </div>
                </div>
            ) : (<>
            <div className="imp-formats">
                <div className="imp-format">
                    <FileText size={18} />
                    <b>CSV</b>
                    <p>One row per set. Only <b>Date</b>, <b>Workout</b> and <b>Exercise</b> are required; use your own exercise names.</p>
                </div>
                <div className="imp-format">
                    <FileSpreadsheet size={18} />
                    <b>Excel</b>
                    <p>The same columns on a sheet named <b>Sets</b>, so you can keep working in your spreadsheet.</p>
                </div>
                <div className="imp-format">
                    <Braces size={18} />
                    <b>JSON</b>
                    <p>A Bloom backup. Brings templates, set types, GPS tracks and your body log too.</p>
                </div>
                <div className="imp-format">
                    <Scale size={18} />
                    <b>Weight log</b>
                    <p>A CSV or Excel file from a scale or health app: a <b>Date</b> and a <b>Weight</b> column, body fat if you have it.</p>
                </div>
                {nutrition && (
                    <div className="imp-format">
                        <Utensils size={18} />
                        <b>MacroFactor</b>
                        <p>Its food log or quick export (.xlsx): your food, weigh-ins and expenditure go to the food log and body log.</p>
                    </div>
                )}
            </div>
            <p className="imp-file-links">
                <button type="button" className="imp-link" onClick={() => downloadBlob(exampleBlob("csv"), "bloom-import-example.csv")}><Download size={14} /> Example CSV</button>
                <Link className="imp-link" to="/docs/import" target="_blank"><BookOpen size={14} /> Every column and value</Link>
            </p>
            </>)}

            <ImportHistory history={history} onUndo={onUndoHistory} />
        </div>
    );
}
export default FileStep;
