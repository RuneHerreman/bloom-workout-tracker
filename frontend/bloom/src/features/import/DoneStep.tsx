import { RotateCcw, Check, AlertTriangle } from "../../components/icons/index.tsx";
import type { ImportResult } from "../logbook/api.ts";
import Button from "../../components/ui/Button.tsx";
import UndoImport from "./UndoImport.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";
import {t, tn} from "../../i18n/index.ts";

export interface Done {
    result: ImportResult;
    templateIds: string[];
    exerciseIds: string[];
    undone: boolean;
}

const fmtDate = (d: Date) => d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return fmtDate(new Date(y, m - 1, d));
};

// ── Done ──────────────────────────────────────────────────────────────────────

function DoneStep({ done, onUndo, onAgain, onOpen }: { done: Done; onUndo: () => void; onAgain: () => void; onOpen: (path: string) => void }) {
    const { result } = done;
    const weighIns = result.body?.imported ?? 0;
    const onlyBody = result.imported === 0 && weighIns > 0;

    if (done.undone) {
        return (
            <Card as="div" className="imp-center imp-done">
                <span className="imp-done-icon muted"><RotateCcw size={24} /></span>
                <h2>{t("Import undone")}</h2>
                <p className="imp-muted">
                    {onlyBody
                        ? t("The {value} from this import were removed.", { value: tn(weighIns, "{count} weigh-in", "{count} weigh-ins") })
                        : t("Removed from this import: {items}.", { items: [tn(result.imported, "{count} workout", "{count} workouts"), done.templateIds.length ? tn(done.templateIds.length, "{count} template", "{count} templates") : "", done.exerciseIds.length ? tn(done.exerciseIds.length, "{count} new exercise", "{count} new exercises") : "", weighIns ? tn(weighIns, "{count} weigh-in", "{count} weigh-ins") : ""].filter(Boolean).join(", ") })}
                </p>
                <Button variant="primary" onClick={onAgain}>{t("Import a file")}</Button>
            </Card>
        );
    }

    return (
        <Card as="div" className="imp-center imp-done">
            <span className="imp-done-icon"><Check size={26} /></span>
            <h2>{onlyBody ? t("{value} imported", { value: tn(weighIns, "{count} weigh-in", "{count} weigh-ins") }) : t("{value} imported", { value: tn(result.imported, "{count} workout", "{count} workouts") })}</h2>
            <p className="imp-muted">
                {[
                    !onlyBody && weighIns ? t("{value} added to your body log", { value: tn(weighIns, "{count} weigh-in", "{count} weigh-ins") }) : null,
                    result.body?.skipped ? t("{skipped} {value} already in your log", { skipped: result.body.skipped, value: result.body.skipped === 1 ? t("day was") : t("days were") }) : null,
                    result.body?.droppedBodyFat ? t("{value} out of range, weight kept", { value: tn(result.body.droppedBodyFat, "{count} body fat reading", "{count} body fat readings") }) : null,
                    result.skipped ? t("{skipped} already in Bloom were skipped", { skipped: result.skipped }) : null,
                    done.exerciseIds.length ? t("{value} added", { value: tn(done.exerciseIds.length, "{count} new exercise", "{count} new exercises") }) : null,
                    done.templateIds.length ? t("{value} added", { value: tn(done.templateIds.length, "{count} template", "{count} templates") }) : null,
                ].filter(Boolean).join(" · ") || (onlyBody ? t("Your trend is in Insights.") : t("Your history is in your logbook."))}
            </p>
            {(result.body?.failures.length ?? 0) > 0 && (
                <details className="imp-warn-inline">
                    <summary><AlertTriangle size={14} />{" "}{t("{value} couldn't be imported", { value: tn(result.body.failures.length, "{count} day", "{count} days") })}</summary>
                    <ul>{result.body.failures.slice(0, 30).map(f => <li key={f.date}>{fmtDay(f.date)}: {f.reason}</li>)}</ul>
                </details>
            )}
            {result.failures.length > 0 && (
                <details className="imp-warn-inline">
                    <summary><AlertTriangle size={14} />{" "}{t("{value} couldn't be imported", { value: tn(result.failures.length, "{count} workout", "{count} workouts") })}</summary>
                    <ul>{result.failures.slice(0, 30).map(f => <li key={f.index}>{f.name} ({fmtDate(new Date(f.loggedAt))}): {f.reason}</li>)}</ul>
                </details>
            )}
            <div className="imp-row">
                {onlyBody ? (
                    <Button variant="primary" onClick={() => onOpen("/insights/weight")}>{t("See your trend")}</Button>
                ) : (
                    <>
                        <Button variant="primary" onClick={() => onOpen("/logbook")}>{t("Open logbook")}</Button>
                        <Button variant="secondary" onClick={() => onOpen("/insights")}>{t("See your progress")}</Button>
                    </>
                )}
            </div>
            <div className="imp-undo">
                <UndoImport label={t("Undo this import")} onUndo={onUndo} />
            </div>
        </Card>
    );
}
export default DoneStep;
