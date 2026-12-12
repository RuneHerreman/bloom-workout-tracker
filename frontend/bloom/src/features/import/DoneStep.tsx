import { useState } from "react";
import { RotateCcw, Check, Undo2, AlertTriangle } from "lucide-react";
import type { ImportResult } from "../logbook/api.ts";
import Card from "../../components/ui/Card.tsx";

export interface Done {
    result: ImportResult;
    templateIds: string[];
    exerciseIds: string[];
    undone: boolean;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return fmtDate(new Date(y, m - 1, d));
};

// ── Done ──────────────────────────────────────────────────────────────────────

function DoneStep({ done, onUndo, onAgain, onOpen }: { done: Done; onUndo: () => void; onAgain: () => void; onOpen: (path: string) => void }) {
    const [confirming, setConfirming] = useState(false);
    const { result } = done;
    const weighIns = result.body?.imported ?? 0;
    const onlyBody = result.imported === 0 && weighIns > 0;

    if (done.undone) {
        return (
            <Card as="div" className="imp-center imp-done">
                <span className="imp-done-icon muted"><RotateCcw size={24} /></span>
                <h2>Import undone</h2>
                <p className="imp-muted">
                    {onlyBody
                        ? `The ${plural(weighIns, "weigh-in")} from this import were removed.`
                        : `The ${plural(result.imported, "workout")}${done.templateIds.length ? `, ${plural(done.templateIds.length, "template")}` : ""}${done.exerciseIds.length ? `, ${plural(done.exerciseIds.length, "new exercise")}` : ""}${weighIns ? ` and ${plural(weighIns, "weigh-in")}` : ""} from this import were removed.`}
                </p>
                <button className="imp-btn primary" onClick={onAgain}>Import a file</button>
            </Card>
        );
    }

    return (
        <Card as="div" className="imp-center imp-done">
            <span className="imp-done-icon"><Check size={26} /></span>
            <h2>{onlyBody ? `${plural(weighIns, "weigh-in")} imported` : `${plural(result.imported, "workout")} imported`}</h2>
            <p className="imp-muted">
                {[
                    !onlyBody && weighIns ? `${plural(weighIns, "weigh-in")} added to your body log` : null,
                    result.body?.skipped ? `${result.body.skipped} ${result.body.skipped === 1 ? "day was" : "days were"} already in your log` : null,
                    result.body?.droppedBodyFat ? `${plural(result.body.droppedBodyFat, "body fat reading")} out of range, weight kept` : null,
                    result.skipped ? `${result.skipped} already in Bloom were skipped` : null,
                    done.exerciseIds.length ? `${plural(done.exerciseIds.length, "new exercise")} added` : null,
                    done.templateIds.length ? `${plural(done.templateIds.length, "template")} added` : null,
                ].filter(Boolean).join(" · ") || (onlyBody ? "Your trend is in Insights." : "Your history is in your logbook.")}
            </p>
            {(result.body?.failures.length ?? 0) > 0 && (
                <details className="imp-warn-inline">
                    <summary><AlertTriangle size={14} /> {plural(result.body.failures.length, "day")} couldn't be imported</summary>
                    <ul>{result.body.failures.slice(0, 30).map(f => <li key={f.date}>{fmtDay(f.date)}: {f.reason}</li>)}</ul>
                </details>
            )}
            {result.failures.length > 0 && (
                <details className="imp-warn-inline">
                    <summary><AlertTriangle size={14} /> {plural(result.failures.length, "workout")} couldn't be imported</summary>
                    <ul>{result.failures.slice(0, 30).map(f => <li key={f.index}>{f.name} ({fmtDate(new Date(f.loggedAt))}): {f.reason}</li>)}</ul>
                </details>
            )}
            <div className="imp-row">
                {onlyBody ? (
                    <button className="imp-btn primary" onClick={() => onOpen("/insights/weight")}>See your trend</button>
                ) : (
                    <>
                        <button className="imp-btn primary" onClick={() => onOpen("/logbook")}>Open logbook</button>
                        <button className="imp-btn secondary" onClick={() => onOpen("/insights")}>See your progress</button>
                    </>
                )}
            </div>
            <div className="imp-undo">
                {confirming ? (
                    <>
                        <span>Remove everything this import added?</span>
                        <button className="imp-btn danger" onClick={onUndo}><Undo2 size={14} /> Yes, undo import</button>
                        <button className="imp-btn ghost" onClick={() => setConfirming(false)}>Keep it</button>
                    </>
                ) : (
                    <button className="imp-link" onClick={() => setConfirming(true)}><Undo2 size={14} /> Undo this import</button>
                )}
            </div>
        </Card>
    );
}
export default DoneStep;
