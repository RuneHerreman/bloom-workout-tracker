import { useRef, useState, type ReactNode } from "react";
import { Scale, ArrowLeft, Calendar, Upload, FileText, FileSpreadsheet, Braces, Download, Utensils } from "lucide-react";
import type { ImportBatchSummary } from "../logbook/api.ts";
import { LB, type BodyUnit } from "../export/bodyImport.ts";
import type { DateOrder, ParsedFile } from "../export/importData.ts";
import { downloadBlob } from "../export/exportData.ts";
import { exampleBlob } from "../export/importData.ts";
import ImportHistory from "./ImportHistory.tsx";
import "./import.css";
import Card from "../../components/ui/Card.tsx";
import Chip from "../../components/ui/Chip.tsx";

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
            <Card as="div" className="imp-question">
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
            </Card>
        );
    }

    if (parsed) {
        // Dates like 02/11/2026 could be either order and nothing in the file decides it.
        const sample = parsed.dateOrder.sample ?? "02/11/2026";
        const [a, b, y] = sample.split(/[/.-]/).map(Number);
        const asDate = (d: number, m: number) => fmtDate(new Date(y, m - 1, d));
        return (
            <Card as="div" className="imp-question">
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
            </Card>
        );
    }

    const formats: { icon: ReactNode; label: string; hint: string }[] = macroFactor
        ? [
            { icon: <Utensils size={14} aria-hidden />, label: "Food log", hint: "MacroFactor: More, Data management, Data export, Granular" },
            { icon: <Scale size={14} aria-hidden />, label: "Quick export", hint: "Scale weights and expenditure; import it too, in any order" },
        ]
        : [
            { icon: <FileText size={14} aria-hidden />, label: "CSV", hint: "One row per set. Date, Workout and Exercise are required" },
            { icon: <FileSpreadsheet size={14} aria-hidden />, label: "Excel", hint: "The same columns on a sheet named Sets" },
            { icon: <Braces size={14} aria-hidden />, label: "Bloom backup", hint: "JSON: templates, set types, GPS tracks and body log" },
            { icon: <Scale size={14} aria-hidden />, label: "Weight log", hint: "A Date and a Weight column, body fat optional" },
            ...(nutrition ? [{ icon: <Utensils size={14} aria-hidden />, label: "MacroFactor", hint: "Food log or quick export (.xlsx)" }] : []),
        ];

    return (
        <div className="imp-file">
            <div
                className={`imp-drop${dragging ? " dragging" : ""}`}
                onDragOver={e => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); }}
            >
                <span className="imp-drop-icon"><Upload size={24} aria-hidden /></span>
                <h2>{macroFactor ? "Drop your MacroFactor export" : "Drop a file to import"}</h2>
                <button type="button" className="imp-btn primary" disabled={!ready} onClick={() => input.current?.click()}>
                    {ready ? "Choose file" : "Loading…"}
                </button>
                <input ref={input} type="file" accept=".csv,.xlsx,.json" hidden onChange={e => { if (e.target.files?.[0]) onFile(e.target.files[0]); e.target.value = ""; }} />
                <ul className="imp-chips" aria-label="Accepted files">
                    {formats.map(f => (
                        <li key={f.label} title={f.hint}><Chip icon={f.icon}>{f.label}</Chip></li>
                    ))}
                </ul>
                {!macroFactor && (
                    <p className="imp-file-links">
                        <button type="button" className="imp-link" onClick={() => downloadBlob(exampleBlob("csv"), "bloom-import-example.csv")}><Download size={14} aria-hidden /> Example CSV</button>
                    </p>
                )}
            </div>

            <ImportHistory history={history} onUndo={onUndoHistory} />
        </div>
    );
}
export default FileStep;
