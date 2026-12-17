import { AlertTriangle, Check, RotateCcw } from "lucide-react";
import type { ImportMacroFactorOutput } from "../food/types.ts";
import Button from "../../components/ui/Button.tsx";
import UndoImport from "./UndoImport.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";

const plural = (n: number, w: string) => `${n.toLocaleString("en-GB")} ${w}${n === 1 ? "" : "s"}`;
const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
};

export interface MacroFactorImportDone { result: ImportMacroFactorOutput; undone: boolean }

/** After a MacroFactor import: what changed, where to see it, and undo. */
function MacroFactorDone({ done, onUndo, onAgain, onOpen }: { done: MacroFactorImportDone; onUndo: () => void; onAgain: () => void; onOpen: (path: string) => void }) {
    const { result } = done;
    const foodDays = result.foodDays.added + result.foodDays.updated;
    const weighIns = result.weights.added + result.weights.updated;

    if (done.undone) {
        return (
            <Card as="div" className="imp-center imp-done">
                <span className="imp-done-icon muted"><RotateCcw size={24} /></span>
                <h2>Import undone</h2>
                <p className="imp-muted">The food, weigh-ins and expenditure from this import were removed. What you logged in Bloom is still there.</p>
                <Button variant="primary" onClick={onAgain}>Import a file</Button>
            </Card>
        );
    }

    const changed = foodDays > 0 || weighIns > 0 || result.expenditureDays > 0;
    return (
        <Card as="div" className="imp-center imp-done">
            <span className="imp-done-icon"><Check size={26} /></span>
            <h2>{foodDays ? `${plural(foodDays, "day")} of food imported` : weighIns ? `${plural(weighIns, "weigh-in")} imported` : changed ? "Expenditure imported" : "Nothing new to import"}</h2>
            <p className="imp-muted">
                {[
                    result.foodEntries ? `${plural(result.foodEntries, "food")} in your food log` : null,
                    result.foodDays.updated ? `${plural(result.foodDays.updated, "day")} updated from an earlier import` : null,
                    result.foodDays.skipped ? `${plural(result.foodDays.skipped, "day")} you logged in Bloom kept as they were` : null,
                    weighIns && foodDays ? `${plural(weighIns, "weigh-in")} added to your body log` : null,
                    result.weights.skipped ? `${plural(result.weights.skipped, "weigh-in")} already in your log kept` : null,
                    result.expenditureDays ? `MacroFactor's expenditure for ${plural(result.expenditureDays, "day")}` : null,
                ].filter(Boolean).join(" · ") || "Every day in this file was logged in Bloom already."}
            </p>
            {result.failures.length > 0 && (
                <details className="imp-warn-inline">
                    <summary><AlertTriangle size={14} /> {plural(result.failures.length, "day")} couldn't be imported</summary>
                    <ul>{result.failures.slice(0, 30).map(f => <li key={`${f.kind}${f.date}`}>{fmtDay(f.date)} ({f.kind}): {f.reason}</li>)}</ul>
                </details>
            )}
            <div className="imp-row">
                <Button variant="primary" onClick={() => onOpen("/food")}>Open food log</Button>
                {weighIns > 0 && <Button variant="secondary" onClick={() => onOpen("/insights/weight")}>See your trend</Button>}
            </div>
            {result.batchId && (
                <div className="imp-undo">
                    <UndoImport label="Undo this import" onUndo={onUndo} />
                </div>
            )}
        </Card>
    );
}
export default MacroFactorDone;
