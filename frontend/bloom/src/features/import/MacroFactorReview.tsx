import { AlertTriangle, Upload, ArrowLeft } from "lucide-react";
import type { ParsedMacroFactor } from "../export/macroFactorImport.ts";
import Card from "../../components/ui/Card.tsx";

const plural = (n: number, w: string) => `${n.toLocaleString("en-GB")} ${w}${n === 1 ? "" : "s"}`;
const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
const whole = (n: number) => Math.round(n).toLocaleString("en-GB");

// ── Review: a MacroFactor export ──────────────────────────────────────────────

function MacroFactorReview({ mf, onBack, onImport }: {
    mf: ParsedMacroFactor;
    onBack: () => void;
    onImport: () => void;
}) {
    const foods = mf.food.reduce((n, d) => n + d.entries.length, 0);
    const recent = [...mf.food].reverse().slice(0, 7).map(d => ({
        date: d.date,
        count: d.entries.length,
        kcal: d.entries.reduce((s, e) => s + e.kcal, 0),
        protein: d.entries.reduce((s, e) => s + e.proteinG, 0),
        carbs: d.entries.reduce((s, e) => s + e.carbsG, 0),
        fat: d.entries.reduce((s, e) => s + e.fatG, 0),
    }));
    const days = mf.food.length || mf.weights.length || mf.expenditure.length;
    const range = (list: { date: string }[]) => list.length ? `${fmtDay(list[0].date)} to ${fmtDay(list[list.length - 1].date)}` : "none in this file";

    return (
        <div className="imp-step">
            <div className="imp-metrics">
                <div className="imp-metric">
                    <span>Food log days</span><b>{whole(mf.food.length)}</b>
                    <small>{range(mf.food)}</small>
                </div>
                <div className="imp-metric"><span>Foods</span><b>{whole(foods)}</b><small>{foods ? "with their time and amount" : "none in this file"}</small></div>
                <div className="imp-metric">
                    <span>Weigh-ins</span><b>{whole(mf.weights.length)}</b>
                    <small>{mf.weights.length ? (mf.weightUnit === "lb" ? "converted from pounds" : "in kilograms") : "in MacroFactor's quick export"}</small>
                </div>
                <div className="imp-metric">
                    <span>Expenditure</span><b>{whole(mf.expenditure.length)}</b>
                    <small>{mf.expenditure.length ? "days, kept next to Bloom's estimate" : "in MacroFactor's quick export"}</small>
                </div>
            </div>

            {recent.length > 0 && (
                <Card as="div" >
                    <p className="imp-eyebrow">Most recent days</p>
                    <div className="imp-table-scroll" tabIndex={0} role="region" aria-label="Most recent days">
                        <table className="imp-body-table">
                            <thead><tr><th>Day</th><th className="num">Foods</th><th className="num">kcal</th><th className="num">Protein</th><th className="num">Carbs</th><th className="num">Fat</th></tr></thead>
                            <tbody>
                                {recent.map(d => (
                                    <tr key={d.date}>
                                        <td>{fmtDay(d.date)}</td>
                                        <td className="num">{d.count}</td>
                                        <td className="num">{whole(d.kcal)}</td>
                                        <td className="num">{whole(d.protein)} g</td>
                                        <td className="num">{whole(d.carbs)} g</td>
                                        <td className="num">{whole(d.fat)} g</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            <p className="imp-muted small">
                Days you logged in Bloom yourself are kept as they are. Importing a newer MacroFactor export later updates these
                days instead of adding them twice, and the whole import can be undone from your import history.
            </p>

            {mf.warnings.length > 0 && (
                <Card as="div" className="imp-warn">
                    <p className="imp-warn-title"><AlertTriangle size={15} /> Notes on this file</p>
                    <details>
                        <summary>{plural(mf.warnings.length, "row")} couldn't be read</summary>
                        <ul>{mf.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}</ul>
                    </details>
                </Card>
            )}

            <div className="imp-footer" role="group" aria-label="Actions">
                <button type="button" className="imp-btn ghost" onClick={onBack}><ArrowLeft size={15} /> Choose another file</button>
                <div className="imp-footer-right">
                    <button type="button" className="imp-btn primary" disabled={days === 0} onClick={onImport}>
                        <Upload size={15} /> {mf.food.length ? `Import ${plural(mf.food.length, "day")} of food` : `Import ${plural(days, "day")}`}
                    </button>
                </div>
            </div>
        </div>
    );
}
export default MacroFactorReview;
