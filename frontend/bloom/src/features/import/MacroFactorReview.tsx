import { AlertTriangle, Upload, ArrowLeft } from "../../components/icons/index.tsx";
import type { ParsedMacroFactor } from "../export/macroFactorImport.ts";
import Button from "../../components/ui/Button.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";
import {t, tn} from "../../i18n/index.ts";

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
    const range = (list: { date: string }[]) => list.length ? t("{value} to {value2}", { value: fmtDay(list[0].date), value2: fmtDay(list[list.length - 1].date) }) : t("none in this file");

    return (
        <div className="imp-step">
            <Card as="section" aria-label={t("In this file")}>
                <StatGrid stats={[
                    { label: t("Food log days"), value: whole(mf.food.length), note: range(mf.food) },
                    { label: t("Foods"), value: whole(foods), note: foods ? t("with their time and amount") : t("none in this file") },
                    { label: t("Weigh-ins"), value: whole(mf.weights.length), note: mf.weights.length ? (mf.weightUnit === "lb" ? t("converted from pounds") : t("in kilograms")) : t("in the quick export") },
                    { label: t("Expenditure"), value: whole(mf.expenditure.length), note: mf.expenditure.length ? t("days, kept next to Bloom's estimate") : t("in the quick export") },
                ]} />
            </Card>

            {recent.length > 0 && (
                <Card as="div" >
                    <p className="imp-eyebrow">{t("Most recent days")}</p>
                    <div className="imp-table-scroll" tabIndex={0} role="region" aria-label={t("Most recent days")}>
                        <table className="imp-body-table">
                            <thead><tr><th>{t("Day")}</th><th className="num">{t("Foods")}</th><th className="num">kcal</th><th className="num">{t("Protein")}</th><th className="num">{t("Carbs")}</th><th className="num">{t("Fat")}</th></tr></thead>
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
                {t("Days you logged in Bloom yourself are kept as they are. Importing a newer MacroFactor export later updates these days instead of adding them twice, and the whole import can be undone from your import history.")}
            </p>

            {mf.warnings.length > 0 && (
                <Card as="div" className="imp-warn">
                    <p className="imp-warn-title"><AlertTriangle size={15} />{" "}{t("Notes on this file")}</p>
                    <details>
                        <summary>{t("{value} couldn't be read", { value: tn(mf.warnings.length, "{count} row", "{count} rows") })}</summary>
                        <ul>{mf.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}</ul>
                    </details>
                </Card>
            )}

            <div className="imp-footer" role="group" aria-label={t("Actions")}>
                <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onBack}>{t("Back")}</Button>
                                <Button variant="primary" disabled={days === 0} icon={<Upload aria-hidden />} onClick={onImport}>
                    {mf.food.length ? t("Import {value} of food", { value: tn(mf.food.length, "{count} day", "{count} days") }) : t("Import {value}", { value: tn(days, "{count} day", "{count} days") })}
                </Button>
            </div>
        </div>
    );
}
export default MacroFactorReview;
