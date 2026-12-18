import { useRef, useState } from "react";
import { Scale, ArrowLeft, Calendar, Upload, Download } from "../../components/icons/index.tsx";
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
import {t} from "../../i18n/index.ts";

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
                    <h2>{t("Are these weights in kilograms or pounds?")}</h2>
                    <p className="imp-muted">{t("The weight column in")}{" "}<b>{parsed.fileName}</b>{" "}{t("has no unit, and a typical value of")}{" "}<code>{fmt(m)}</code>{" "}{t("could be either.")}</p>
                    <div className="imp-options">
                        <Button onClick={() => onUnit("kg")}>{t("Kilograms: {value} kg", { value: fmt(m) })}</Button>
                        <Button onClick={() => onUnit("lb")}>{t("Pounds: {value} lb = {value2} kg", { value: fmt(m), value2: fmt(m * LB) })}</Button>
                    </div>
                    <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onCancel}>{t("Choose another file")}</Button>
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
                    <h2>{t("How are dates written in this file?")}</h2>
                    <p className="imp-muted">{t("Every date in")}{" "}<b>{parsed.fileName}</b>{" "}{t("would make sense either way, so tell Bloom how to read")}{" "}<code>{sample}</code>.</p>
                    <div className="imp-options">
                        <Button onClick={() => onDateOrder("dmy")}>{t("Day first (DD/MM/YYYY): {value}", { value: asDate(a, b) })}</Button>
                        <Button onClick={() => onDateOrder("mdy")}>{t("Month first (MM/DD/YYYY): {value}", { value: asDate(b, a) })}</Button>
                    </div>
                    <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onCancel}>{t("Choose another file")}</Button>
                </div>
            </Card>
        );
    }

    const formats: [string, string][] = macroFactor
        ? [
            [t("Food log"), t("In MacroFactor: More, Data management, Data export, Granular.")],
            [t("Quick export"), t("Scale weights and expenditure. Import it too, in any order.")],
        ]
        : [
            [t("Strong, Hevy and FitNotes"), t("The CSV you export from the app's settings.")],
            ["CSV or Excel", t("One row per set, with at least the columns Date, Workout and Exercise.")],
            [t("Bloom backup"), t("The JSON file from Export data: templates, set types, GPS tracks and your body log.")],
            [t("Weight log"), t("A Date and a Weight column, body fat optional.")],
            ...(nutrition ? [["MacroFactor", t("Food log or quick export (.xlsx).")] as [string, string]] : []),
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
                <h2>{macroFactor ? t("Choose your MacroFactor export") : t("Choose a file to import")}</h2>
                <p className="imp-muted imp-formats">
                    {macroFactor ? t("Food log or quick export (.xlsx)") : nutrition ? t("Strong, Hevy, FitNotes, CSV, Excel, Bloom backup, weight log or MacroFactor") : t("Strong, Hevy, FitNotes, CSV, Excel, Bloom backup or weight log")}
                    <InfoHint title={t("What you can import")} label={t("What each file needs")}>
                        {formats.map(([name, hint]) => <p key={name}><b>{name}</b><br />{hint}</p>)}
                    </InfoHint>
                </p>
                <input ref={input} type="file" accept=".csv,.xlsx,.json" hidden onChange={e => { if (e.target.files?.[0]) onFile(e.target.files[0]); e.target.value = ""; }} />
                <Button variant="primary" icon={<Upload aria-hidden />} disabled={!ready} onClick={() => input.current?.click()}>{ready ? t("Choose file") : t("Loading…")}</Button>
                {!macroFactor && (
                    <Button variant="link" icon={<Download aria-hidden />} onClick={() => downloadBlob(exampleBlob("csv"), "bloom-import-example.csv")}>{t("Example CSV")}</Button>
                )}
            </div>

            <ImportHistory history={history} onUndo={onUndoHistory} />
        </div>
    );
}
export default FileStep;
