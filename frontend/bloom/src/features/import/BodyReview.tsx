import { AlertTriangle, Upload, ArrowLeft } from "lucide-react";
import type { ParsedFile } from "../export/importData.ts";
import type { ParsedBody } from "../export/bodyImport.ts";
import Button from "../../components/ui/Button.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const fmtDate = (d: Date) => d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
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
            <Card as="section" aria-label="In this file">
                <StatGrid stats={[
                    { label: "New weigh-ins", value: fresh.length, note: fresh.length ? `${fmtDay(fresh[0].date)} to ${fmtDay(fresh[fresh.length - 1].date)}` : undefined },
                    ...(withFat ? [{ label: "With body fat", value: withFat, note: "added to the same days" }] : []),
                    { label: "Weight", value: weights.length ? `${num1(Math.min(...weights))}–${kg(Math.max(...weights))}` : "—", note: unit === "lb" ? "converted from pounds" : "read as kilograms" },
                    ...(already ? [{ label: "Already in your log", value: already, note: "kept as they are" }] : []),
                ]} />
            </Card>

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
                <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onBack}>Back</Button>
                                {fresh.length === 0 && <span className="imp-muted imp-footer-note">Every day in this file is already in your log.</span>}
                <Button variant="primary" disabled={fresh.length === 0} icon={<Upload aria-hidden />} onClick={onImport}>
                    Import {plural(fresh.length, "weigh-in")}
                </Button>
            </div>
        </div>
    );
}
export default BodyReview;
