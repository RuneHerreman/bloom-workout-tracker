import { AlertTriangle, Upload, ArrowLeft } from "lucide-react";
import type { ParsedMacroFactor } from "../export/macroFactorImport.ts";
import Button from "../../components/ui/Button.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";

const plural = (n: number, w: string) => `${n.toLocaleString("en-GB")} ${w}${n === 1 ? "" : "s"}`;
const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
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
            <Card as="section" aria-label="In this file">
                <StatGrid stats={[
                    { label: "Food log days", value: whole(mf.food.length), note: range(mf.food) },
                    { label: "Foods", value: whole(foods), note: foods ? "with their time and amount" : "none in this file" },
                    { label: "Weigh-ins", value: whole(mf.weights.length), note: mf.weights.length ? (mf.weightUnit === "lb" ? "converted from pounds" : "in kilograms") : "in the quick export" },
                    { label: "Expenditure", value: whole(mf.expenditure.length), note: mf.expenditure.length ? "days, kept next to Bloom's estimate" : "in the quick export" },
                ]} />
            </Card>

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
                <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onBack}>Back</Button>
                                <Button variant="primary" disabled={days === 0} icon={<Upload aria-hidden />} onClick={onImport}>
                    {mf.food.length ? `Import ${plural(mf.food.length, "day")} of food` : `Import ${plural(days, "day")}`}
                </Button>
            </div>
        </div>
    );
}
export default MacroFactorReview;
