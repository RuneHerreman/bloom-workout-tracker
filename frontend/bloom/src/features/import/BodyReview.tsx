import { AlertTriangle, Upload, ArrowLeft } from "lucide-react";
import type { ParsedFile } from "../export/importData.ts";
import type { ParsedBody } from "../export/bodyImport.ts";
import Card from "../../components/ui/Card.tsx";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return fmtDate(new Date(y, m - 1, d));
};
const num1 = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const kg = (n: number) => `${num1(n)} kg`;

// ── Review: a weight log ──────────────────────────────────────────────────────

function BodyReview({ parsed, fresh, already, onBack, onImport }: {
    parsed: ParsedFile;
    fresh: ParsedBody[];
    already: number;
    onBack: () => void;
    onImport: () => void;
}) {
    const withFat = fresh.filter(d => d.bodyFatPct != null).length;
    const weights = fresh.map(d => d.weightKg);
    const recent = [...fresh].reverse().slice(0, 8);
    const unit = parsed.bodyUnit?.used;

    return (
        <div className="imp-step">
            <div className="imp-metrics">
                <div className="imp-metric">
                    <span>New weigh-ins</span><b>{fresh.length}</b>
                    {fresh.length > 0 && <small>{fmtDay(fresh[0].date)} to {fmtDay(fresh[fresh.length - 1].date)}</small>}
                </div>
                <div className="imp-metric"><span>With body fat</span><b>{withFat}</b><small>{withFat ? "added to the same days" : "none in this file"}</small></div>
                <div className="imp-metric">
                    <span>Weight</span><b>{weights.length ? `${num1(Math.min(...weights))}–${kg(Math.max(...weights))}` : "—"}</b>
                    <small>{unit === "lb" ? "converted from pounds" : "read as kilograms"}</small>
                </div>
                <div className="imp-metric"><span>Already in your log</span><b>{already}</b><small>kept as they are</small></div>
            </div>

            {recent.length > 0 && (
                <Card as="div" >
                    <p className="imp-eyebrow">Most recent weigh-ins</p>
                    <table className="imp-body-table">
                        <thead><tr><th>Day</th><th className="num">Weight</th><th className="num">Body fat</th></tr></thead>
                        <tbody>
                            {recent.map(d => (
                                <tr key={d.date}>
                                    <td>{fmtDay(d.date)}</td>
                                    <td className="num">{kg(d.weightKg)}</td>
                                    <td className="num">{d.bodyFatPct != null ? `${d.bodyFatPct}%` : "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}

            {parsed.warnings.length > 0 && (
                <Card as="div" className="imp-warn">
                    <p className="imp-warn-title"><AlertTriangle size={15} /> Notes on this file</p>
                    <details>
                        <summary>{plural(parsed.warnings.length, "note")} about this file</summary>
                        <ul>{parsed.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}</ul>
                    </details>
                </Card>
            )}

            <div className="imp-footer" role="group" aria-label="Actions">
                <button type="button" className="imp-btn ghost" onClick={onBack}><ArrowLeft size={15} /> Choose another file</button>
                <div className="imp-footer-right">
                    {fresh.length === 0 && <span className="imp-muted">Every day in this file is already in your log.</span>}
                    <button type="button" className="imp-btn primary" disabled={fresh.length === 0} onClick={onImport}>
                        <Upload size={15} /> Import {plural(fresh.length, "weigh-in")}
                    </button>
                </div>
            </div>
        </div>
    );
}
export default BodyReview;
