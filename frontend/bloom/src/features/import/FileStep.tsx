import { useRef, useState } from "react";
import { Scale, ArrowLeft, Calendar, Upload, Download } from "lucide-react";
import type { ImportBatchSummary } from "../logbook/api.ts";
import { LB, type BodyUnit } from "../export/bodyImport.ts";
import type { DateOrder, ParsedFile } from "../export/importData.ts";
import { downloadBlob } from "../export/exportData.ts";
import { exampleBlob } from "../export/importData.ts";
import ImportHistory from "./ImportHistory.tsx";
import "./import.css";
import Card from "../../components/ui/Card.tsx";
import Button from "../../components/ui/Button.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import { locale } from "../../i18n/index.ts";

const fmtDate = (d: Date) => d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });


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
                        <Button onClick={() => onUnit("kg")}>Kilograms: {fmt(m)} kg</Button>
                        <Button onClick={() => onUnit("lb")}>Pounds: {fmt(m)} lb = {fmt(m * LB)} kg</Button>
                    </div>
                    <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onCancel}>Choose another file</Button>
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
                        <Button onClick={() => onDateOrder("dmy")}>Day first (DD/MM/YYYY): {asDate(a, b)}</Button>
                        <Button onClick={() => onDateOrder("mdy")}>Month first (MM/DD/YYYY): {asDate(b, a)}</Button>
                    </div>
                    <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onCancel}>Choose another file</Button>
                </div>
            </Card>
        );
    }

    const formats: [string, string][] = macroFactor
        ? [
            ["Food log", "In MacroFactor: More, Data management, Data export, Granular."],
            ["Quick export", "Scale weights and expenditure. Import it too, in any order."],
        ]
        : [
            ["Strong, Hevy and FitNotes", "The CSV you export from the app's settings."],
            ["CSV or Excel", "One row per set, with at least the columns Date, Workout and Exercise."],
            ["Bloom backup", "The JSON file from Export data: templates, set types, GPS tracks and your body log."],
            ["Weight log", "A Date and a Weight column, body fat optional."],
            ...(nutrition ? [["MacroFactor", "Food log or quick export (.xlsx)."] as [string, string]] : []),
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
                <h2>{macroFactor ? "Choose your MacroFactor export" : "Choose a file to import"}</h2>
                <p className="imp-muted imp-formats">
                    {macroFactor ? "Food log or quick export (.xlsx)" : `Strong, Hevy, FitNotes, CSV, Excel, Bloom backup${nutrition ? ", weight log or MacroFactor" : " or weight log"}`}
                    <InfoHint title="What you can import" label="What each file needs">
                        {formats.map(([name, hint]) => <p key={name}><b>{name}</b><br />{hint}</p>)}
                    </InfoHint>
                </p>
                <input ref={input} type="file" accept=".csv,.xlsx,.json" hidden onChange={e => { if (e.target.files?.[0]) onFile(e.target.files[0]); e.target.value = ""; }} />
                <Button variant="primary" icon={<Upload aria-hidden />} disabled={!ready} onClick={() => input.current?.click()}>{ready ? "Choose file" : "Loading…"}</Button>
                {!macroFactor && (
                    <Button variant="link" icon={<Download aria-hidden />} onClick={() => downloadBlob(exampleBlob("csv"), "bloom-import-example.csv")}>Example CSV</Button>
                )}
            </div>

            <ImportHistory history={history} onUndo={onUndoHistory} />
        </div>
    );
}
export default FileStep;
