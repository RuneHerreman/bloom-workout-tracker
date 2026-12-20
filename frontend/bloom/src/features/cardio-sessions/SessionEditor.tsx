import { useState, type RefObject } from "react";
import Sheet from "../../components/ui/Sheet.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import Button from "../../components/ui/Button.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import type { Session, Sport, Step, StepKind, Target } from "./api.ts";
import { formatClock, parseClock } from "./stepMath.ts";
import { SPORTS } from "./sports.ts";
import { t } from "../../i18n/index.ts";

/** A step as typed: the amount in km (m for a swim) or as a time, the target as a pace or a zone. */
interface Draft { kind: StepKind; endsBy: Step["endsBy"]; amount: string; target: Target; targetValue: string }
interface BlockDraft { repeats: string; steps: Draft[] }


const KINDS: { value: StepKind; label: string }[] = [
    { value: "WarmUp", label: t("Warm-up") },
    { value: "Work", label: t("Work") },
    { value: "Recovery", label: t("Recovery") },
    { value: "CoolDown", label: t("Cool-down") },
];

const blank = (kind: StepKind = "Work"): Draft => ({ kind, endsBy: "Time", amount: "", target: "None", targetValue: "" });

const amountText = (s: Step, sport: Sport) =>
    s.endsBy === "Time" ? formatClock(s.amount) : String(sport === "Swim" ? s.amount : s.amount / 1000);

function toDrafts(session: Session | null): BlockDraft[] {
    if (!session) return [{ repeats: "1", steps: [blank("WarmUp")] }, { repeats: "1", steps: [blank("Work")] }];
    return session.blocks.map(b => ({
        repeats: String(b.repeats),
        steps: b.steps.map(s => ({
            kind: s.kind, endsBy: s.endsBy, amount: amountText(s, session.sport), target: s.target,
            targetValue: s.target === "Pace" && s.targetValue ? formatClock(s.targetValue) : String(s.targetValue ?? ""),
        })),
    }));
}

/** The typed step as a step, or null while it isn't complete. */
function toStep(d: Draft, sport: Sport): Step | null {
    const num = Number(d.amount.replace(",", "."));
    const amount = d.endsBy === "Time" ? parseClock(d.amount) : Number.isFinite(num) && num > 0 ? Math.round(sport === "Swim" ? num : num * 1000) : null;
    if (!amount) return null;
    if (d.target === "None") return { kind: d.kind, endsBy: d.endsBy, amount, target: "None", targetValue: null };
    const value = d.target === "Pace" ? parseClock(d.targetValue) : Number(d.targetValue);
    if (!value || (d.target === "HeartRateZone" && (value < 1 || value > 5))) return null;
    return { kind: d.kind, endsBy: d.endsBy, amount, target: d.target, targetValue: value };
}

export default function SessionEditor({ session, anchor, onSave, onDelete, onClose }: {
    /** Null adds a new one. */
    session: Session | null;
    anchor: RefObject<HTMLElement | null>;
    onSave: (session: Session) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    onClose: () => void;
}) {
    const [name, setName] = useState(session?.name ?? "");
    const [sport, setSport] = useState<Sport>(session?.sport ?? "Run");
    const [date, setDate] = useState(session?.date ?? "");
    const [blocks, setBlocks] = useState(() => toDrafts(session));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const built = blocks.map(b => ({ repeats: Number(b.repeats), steps: b.steps.map(s => toStep(s, sport)) }));
    const ready = !!name.trim() && built.length > 0
        && built.every(b => Number.isInteger(b.repeats) && b.repeats >= 1 && b.repeats <= 50 && b.steps.length > 0 && b.steps.every(s => s));

    const setStep = (bi: number, si: number, patch: Partial<Draft>) =>
        setBlocks(bs => bs.map((b, i) => (i !== bi ? b : { ...b, steps: b.steps.map((s, j) => (j === si ? { ...s, ...patch } : s)) })));

    async function act(what: Promise<void>) {
        setBusy(true);
        try { await what; onClose(); }
        catch { setError(t("Couldn't save this. Try again.")); setBusy(false); }
    }

    const perLabel = sport === "Swim" ? t("min per 100 m") : t("min per km");

    return (
        <Sheet title={session ? t("Edit session") : t("New session")} anchor={anchor} onClose={onClose} width={32}>
            <form className="cs-form" onSubmit={e => {
                e.preventDefault();
                if (!ready) return;
                void act(onSave({
                    id: session?.id ?? crypto.randomUUID(), name: name.trim(), sport, date: date || null,
                    blocks: built.map(b => ({ repeats: b.repeats, steps: b.steps as Step[] })),
                }));
            }}>
                <Field label={t("Name")}><Input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></Field>
                <Segmented label={t("Sport")} fill options={SPORTS} value={sport} onChange={setSport} />
                <Field label={t("Date (optional)")}><DatePicker value={date} onChange={setDate} /></Field>

                {blocks.map((b, bi) => (
                    <fieldset key={bi} className="cs-block">
                        <legend>{t("Block {n}", { n: bi + 1 })}</legend>
                        <Field label={t("Repeat")}>
                            <Input value={b.repeats} inputMode="numeric" suffix="×"
                                onChange={e => setBlocks(bs => bs.map((x, i) => (i === bi ? { ...x, repeats: e.target.value } : x)))} />
                        </Field>
                        {b.steps.map((s, si) => (
                            <div key={si} className="cs-step">
                                <FieldGrid cols={3}>
                                    <Field label={t("Step")}>
                                        <Select value={s.kind} options={KINDS} onChange={kind => setStep(bi, si, { kind })} />
                                    </Field>
                                    <Field label={t("Ends by")}>
                                        <Select value={s.endsBy} onChange={endsBy => setStep(bi, si, { endsBy, amount: "" })}
                                            options={[{ value: "Time", label: t("Time") }, { value: "Distance", label: t("Distance") }]} />
                                    </Field>
                                    <Field label={s.endsBy === "Time" ? t("Time") : sport === "Swim" ? t("Metres") : t("Kilometres")}>
                                        <Input value={s.amount} inputMode={s.endsBy === "Time" ? "numeric" : "decimal"}
                                            placeholder={s.endsBy === "Time" ? "10:00" : sport === "Swim" ? "400" : "1"}
                                            onChange={e => setStep(bi, si, { amount: e.target.value })} />
                                    </Field>
                                </FieldGrid>
                                <FieldGrid>
                                    <Field label={t("Target")}>
                                        <Select value={s.target} onChange={target => setStep(bi, si, { target, targetValue: "" })}
                                            options={[
                                                { value: "None", label: t("No target") },
                                                { value: "Pace", label: t("Pace") },
                                                { value: "HeartRateZone", label: t("Heart-rate zone") },
                                            ]} />
                                    </Field>
                                    {s.target !== "None" && (
                                        <Field label={s.target === "Pace" ? perLabel : t("Zone (1 to 5)")}>
                                            <Input value={s.targetValue} inputMode="numeric" placeholder={s.target === "Pace" ? "4:05" : "2"}
                                                onChange={e => setStep(bi, si, { targetValue: e.target.value })} />
                                        </Field>
                                    )}
                                </FieldGrid>
                                {b.steps.length > 1 && (
                                    <Button variant="danger-ghost" size="sm"
                                        onClick={() => setBlocks(bs => bs.map((x, i) => (i === bi ? { ...x, steps: x.steps.filter((_, j) => j !== si) } : x)))}>
                                        {t("Remove step")}
                                    </Button>
                                )}
                            </div>
                        ))}
                        <div className="cs-actions">
                            <Button variant="soft" size="sm" disabled={b.steps.length >= 10}
                                onClick={() => setBlocks(bs => bs.map((x, i) => (i === bi ? { ...x, steps: [...x.steps, blank("Recovery")] } : x)))}>
                                {t("Add a step")}
                            </Button>
                            {blocks.length > 1 && (
                                <Button variant="danger-ghost" size="sm" onClick={() => setBlocks(bs => bs.filter((_, i) => i !== bi))}>{t("Remove block")}</Button>
                            )}
                        </div>
                    </fieldset>
                ))}
                <Button variant="soft" disabled={blocks.length >= 30} onClick={() => setBlocks(bs => [...bs, { repeats: "1", steps: [blank()] }])}>
                    {t("Add a block")}
                </Button>

                {error && <p role="alert" className="ui-field-hint error">{error}</p>}
                <div className="cs-actions">
                    {session && <Button variant="danger-ghost" disabled={busy} onClick={() => void act(onDelete(session.id))}>{t("Delete")}</Button>}
                    <Button type="submit" variant="primary" disabled={!ready || busy}>{t("Save")}</Button>
                </div>
            </form>
        </Sheet>
    );
}
