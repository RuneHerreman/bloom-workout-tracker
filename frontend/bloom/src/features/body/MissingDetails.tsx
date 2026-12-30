import { useState, type FormEvent } from "react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import { patchMe } from "../auth/api.ts";
import { localToday, logBody } from "./api.ts";
import "./body.css";
import { t } from "../../i18n/index.ts";

export type Detail = "weight" | "height" | "birthDate";

const number = (text: string) => Number(text.trim().replace(",", "."));

/**
 * Sign-up doesn't ask what you weigh, how tall you are or when you were born: a page that can't do without asks here,
 * for what's missing only, and saves it to the profile (the weight as today's weigh-in).
 */
function MissingDetails({ missing, onSaved }: { missing: string[]; onSaved: () => void }) {
    const [weight, setWeight] = useState("");
    const [height, setHeight] = useState("");
    const [birthDate, setBirthDate] = useState("");
    const [wrong, setWrong] = useState<Partial<Record<Detail, string>>>({});
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    /** Typing in a field takes its error away. */
    const change = (d: Detail, set: (v: string) => void) => (v: string) => { set(v); setWrong(w => ({ ...w, [d]: undefined })); };
    const needs = (d: Detail) => missing.includes(d);

    async function save(e: FormEvent) {
        e.preventDefault();
        const kg = number(weight), cm = number(height);
        const problems: typeof wrong = {
            ...(needs("weight") && !(kg >= 20 && kg <= 400) ? { weight: t("Enter your weight") } : {}),
            ...(needs("height") && !(cm >= 50 && cm <= 300) ? { height: t("Enter your height") } : {}),
            ...(needs("birthDate") && !birthDate ? { birthDate: t("Pick a date") } : {}),
        };
        setWrong(problems);
        if (Object.keys(problems).length) return;
        setBusy(true);
        setError(null);
        try {
            if (needs("height") || needs("birthDate"))
                await patchMe({ ...(needs("height") ? { height: Math.round(cm) } : {}), ...(needs("birthDate") ? { birthDate } : {}) });
            if (needs("weight")) await logBody(localToday(), { weightKg: kg, bodyFatPct: null });
            onSaved();
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
            setBusy(false);
        }
    }

    return (
        <Card as="form" className="missing-details" onSubmit={save} noValidate aria-label={t("A few details first")}>
            <CardHeader title={t("A few details first")} subtitle={t("To work out what you burn.")} />
            <FieldGrid>
                {needs("weight") && <Field label={t("Weight")} error={wrong.weight}><Input inputMode="decimal" suffix="kg" value={weight} onChange={e => change("weight", setWeight)(e.target.value)} /></Field>}
                {needs("height") && <Field label={t("Height")} error={wrong.height}><Input inputMode="numeric" suffix="cm" value={height} onChange={e => change("height", setHeight)(e.target.value)} /></Field>}
                {needs("birthDate") && <Field label={t("Date of birth")} error={wrong.birthDate} wide={missing.length === 1}><DatePicker birth value={birthDate} max={localToday()} onChange={change("birthDate", setBirthDate)} /></Field>}
            </FieldGrid>
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
            <Button type="submit" variant="primary" busy={busy}>{t("Save")}</Button>
        </Card>
    );
}

export default MissingDetails;
