import { useRef, useState } from "react";
import Button from "../../../components/ui/Button.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import Field, { FieldGrid } from "../../../components/ui/Field.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import StepInput from "../StepInput.tsx";
import { weightForReps } from "../../../utils/bodyMath.ts";
import { BARS, SMALL_PLATES, STEPS, loadable, platesPerSide, warmUps } from "./barLoad.ts";
import { equipmentFor, readEquipment, rememberEquipment, type SavedEquipment } from "./equipment.ts";
import { t } from "../../../i18n/index.ts";

const MAX_TARGET_REPS = 12;
const RIRS = [0, 1, 2, 3];

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const sideText = (plates: number[]) => (plates.length ? plates.map(num).join(" + ") : t("Empty bar"));

/** One end of the bar with its plates, drawn from the collar out. */
function Bar({ plates }: { plates: number[] }) {
    return (
        <div className="bar-side" role="img" aria-label={t("Each side: {plates}", { plates: sideText(plates) })}>
            <span className="bar-shaft" />
            {plates.map((kg, i) => <span key={i} className="bar-plate" data-size={kg >= 20 ? "xl" : kg >= 10 ? "lg" : kg >= 5 ? "md" : "sm"}>{num(kg)}</span>)}
            <span className="bar-end" />
        </div>
    );
}

interface NextSetProps {
    /** The 1RM it's worked out from; null until there is one. */
    oneRmKg: number | null;
    exerciseId: string;
    name: string | null;
    /** The weight counts your own: nothing to warm up to with less of it. */
    bodyweight: boolean;
}

/** The weight for the set you're about to do, what goes on the bar for it, and the warm-up that leads up to it. */
export default function NextSet({ oneRmKg, exerciseId, name, bodyweight }: NextSetProps) {
    const [reps, setReps] = useState("5");
    const [rir, setRir] = useState(2);
    const [saved, setSaved] = useState(readEquipment);
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLDivElement>(null);
    const equipment = equipmentFor(saved, exerciseId, name);
    const { barKg, step } = equipment;

    const count = Number(reps);
    const valid = reps.trim() !== "" && Number.isInteger(count) && count >= 1 && count <= MAX_TARGET_REPS;
    const kg = oneRmKg && valid ? loadable(weightForReps(oneRmKg, count, rir), equipment) : 0;
    const plates = kg > 0 ? platesPerSide(kg, equipment) : null;
    const warmUp = kg > 0 && !bodyweight ? warmUps(kg, equipment) : [];

    function change(next: Partial<SavedEquipment>) {
        const merged = { ...saved, ...next };
        setSaved(merged);
        rememberEquipment(merged);
    }

    const rows = [...warmUp.map((w, i) => ({ set: String(i + 1), ...w, yours: false })), { set: t("Yours"), kg, reps: count, yours: true }];

    return (
        <Card as="section" aria-label={t("Your next set")}>
            <CardHeader title={t("Your next set")} action={
                <div ref={trigger}>
                    <Button variant="soft" size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                        {barKg === null ? t("Rounding") : t("Bar and plates")}
                    </Button>
                </div>
            } />
            <FieldGrid>
                <Field long label={t("Reps to do")} error={reps.trim() && !valid ? t("1 to {max} reps", { max: MAX_TARGET_REPS }) : undefined}>
                    <StepInput label={t("Reps to do")} step={1} min={1} max={MAX_TARGET_REPS} value={reps} onChange={setReps} />
                </Field>
                <Field label={t("Reps to keep in reserve")}>
                    <Segmented label={t("Reps to keep in reserve")} fill value={String(rir)} onChange={x => setRir(Number(x))}
                        options={RIRS.map(x => ({ value: String(x), label: String(x) }))} />
                </Field>
            </FieldGrid>

            <div className="next-set-load" aria-live="polite">
                <div className="tool-hero-main">
                    <span className="tool-result-label">{bodyweight ? t("Weight to lift, your body included") : t("Weight to lift")}</span>
                    <p className={`tool-result-value${kg > 0 ? "" : " tool-result-empty"}`}>{kg > 0 ? `${num(kg)} kg` : "—"}</p>
                </div>
                {plates && <Bar plates={plates} />}
            </div>

            {warmUp.length > 0 && (
                <div className="ui-stat-group">
                    <h3 className="ui-stat-group-label">{t("Warm up to it")}</h3>
                    <table className="plain-table">
                        <thead><tr><th>{t("Set")}</th><th>{t("Weight")}</th>{plates && <th>{t("Each side")}</th>}</tr></thead>
                        <tbody>
                            {rows.map(r => (
                                <tr key={r.set} className={r.yours ? "on" : undefined}>
                                    <td>{r.set}</td>
                                    <td>{num(r.kg)} kg{" × "}{r.reps}</td>
                                    {plates && <td>{sideText(platesPerSide(r.kg, equipment) ?? [])}</td>}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {open && (
                <Sheet title={barKg === null ? t("Rounding") : t("Bar and plates")} anchor={trigger} onClose={() => setOpen(false)} width={21}>
                    <div className="tool-sheet">
                        <Field label={t("Bar")}>
                            <Segmented label={t("Bar")} fill value={String(barKg ?? "none")} onChange={v => change({ bars: { ...saved.bars, [exerciseId]: v === "none" ? null : Number(v) } })}
                                options={[{ value: "none", label: t("None") }, ...BARS.map(b => ({ value: String(b), label: `${b} kg` }))]} />
                        </Field>
                        {barKg === null ? (
                            <Field label={t("Round to")}>
                                <Segmented label={t("Round to")} fill value={String(step)} onChange={v => change({ step: Number(v) })}
                                    options={STEPS.map(s => ({ value: String(s), label: `${num(s)} kg` }))} />
                            </Field>
                        ) : (
                            <Field label={t("Smallest plate")}>
                                <Segmented label={t("Smallest plate")} fill value={String(saved.smallestKg)} onChange={v => change({ smallestKg: Number(v) })}
                                    options={SMALL_PLATES.map(s => ({ value: String(s), label: `${num(s)} kg` }))} />
                            </Field>
                        )}
                    </div>
                </Sheet>
            )}
        </Card>
    );
}
