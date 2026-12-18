import { AlertTriangle, Check, RotateCcw } from "../../components/icons/index.tsx";
import type { ImportMacroFactorOutput } from "../food/types.ts";
import Button from "../../components/ui/Button.tsx";
import UndoImport from "./UndoImport.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";
import {t, tn} from "../../i18n/index.ts";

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
                <h2>{t("Import undone")}</h2>
                <p className="imp-muted">{t("The food, weigh-ins and expenditure from this import were removed. What you logged in Bloom is still there.")}</p>
                <Button variant="primary" onClick={onAgain}>{t("Import a file")}</Button>
            </Card>
        );
    }

    const changed = foodDays > 0 || weighIns > 0 || result.expenditureDays > 0;
    return (
        <Card as="div" className="imp-center imp-done">
            <span className="imp-done-icon"><Check size={26} /></span>
            <h2>{foodDays ? t("{value} of food imported", { value: tn(foodDays, "{count} day", "{count} days") }) : weighIns ? t("{value} imported", { value: tn(weighIns, "{count} weigh-in", "{count} weigh-ins") }) : changed ? t("Expenditure imported") : t("Nothing new to import")}</h2>
            <p className="imp-muted">
                {[
                    result.foodEntries ? t("{value} in your food log", { value: tn(result.foodEntries, "{count} food", "{count} foods") }) : null,
                    result.foodDays.updated ? t("{value} updated from an earlier import", { value: tn(result.foodDays.updated, "{count} day", "{count} days") }) : null,
                    result.foodDays.skipped ? t("{value} you logged in Bloom kept as they were", { value: tn(result.foodDays.skipped, "{count} day", "{count} days") }) : null,
                    weighIns && foodDays ? t("{value} added to your body log", { value: tn(weighIns, "{count} weigh-in", "{count} weigh-ins") }) : null,
                    result.weights.skipped ? t("{value} already in your log kept", { value: tn(result.weights.skipped, "{count} weigh-in", "{count} weigh-ins") }) : null,
                    result.expenditureDays ? t("MacroFactor's expenditure for {value}", { value: tn(result.expenditureDays, "{count} day", "{count} days") }) : null,
                ].filter(Boolean).join(" · ") || t("Every day in this file was logged in Bloom already.")}
            </p>
            {result.failures.length > 0 && (
                <details className="imp-warn-inline">
                    <summary><AlertTriangle size={14} />{" "}{t("{value} couldn't be imported", { value: tn(result.failures.length, "{count} day", "{count} days") })}</summary>
                    <ul>{result.failures.slice(0, 30).map(f => <li key={`${f.kind}${f.date}`}>{fmtDay(f.date)} ({f.kind}): {f.reason}</li>)}</ul>
                </details>
            )}
            <div className="imp-row">
                <Button variant="primary" onClick={() => onOpen("/food")}>{t("Open food log")}</Button>
                {weighIns > 0 && <Button variant="secondary" onClick={() => onOpen("/insights/weight")}>{t("See your trend")}</Button>}
            </div>
            {result.batchId && (
                <div className="imp-undo">
                    <UndoImport label={t("Undo this import")} onUndo={onUndo} />
                </div>
            )}
        </Card>
    );
}
export default MacroFactorDone;
