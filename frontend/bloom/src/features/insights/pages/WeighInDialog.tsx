import Input from "../../../components/ui/Input.tsx";
import Field from "../../../components/ui/Field.tsx";
import Button from "../../../components/ui/Button.tsx";
import { useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import { deleteBody, formatEntryDate, logBody, type BodyEntry } from "../../body/api.ts";
import "../../../assets/css/tools-shared.css";
import "../../body/body.css";
import SheetActions from "../../../components/ui/SheetActions.tsx";
import {t} from "../../../i18n/index.ts";

const parse = (v: string): number | null => {
    const each = v.trim().replace(",", ".");
    if (each === "") return null;
    return /^\d+(\.\d+)?$/.test(each) ? Number(each) : NaN;
};
const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** Change or delete one weigh-in: the weight page's data rows open it. */
function WeighInDialog({ entry, onClose, onChanged }: { entry: BodyEntry; onClose: () => void; onChanged: () => void }) {
    const [weight, setWeight] = useState(num(entry.weightKg));
    const [bodyFat, setBodyFat] = useState(entry.bodyFatPct != null ? num(entry.bodyFatPct) : "");
    const [confirm, setConfirm] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function run(action: () => Promise<unknown>, failed: string) {
        setBusy(true);
        try { await action(); onChanged(); onClose(); }
        catch (e) { setError((e as { error?: string })?.error ?? failed); setBusy(false); }
    }

    function save(e: FormEvent) {
        e.preventDefault();
        const kg = parse(weight), bf = parse(bodyFat);
        if (kg === null || Number.isNaN(kg) || kg < 20 || kg > 400) { setError(t("Weight: 20–400 kg")); return; }
        if (bf !== null && (Number.isNaN(bf) || bf < 3 || bf > 70)) { setError(t("Body fat: 3–70%")); return; }
        void run(() => logBody(entry.date, bf === null ? { weightKg: kg, clearBodyFat: true } : { weightKg: kg, bodyFatPct: bf }), t("Couldn't save"));
    }

    return (
        <Overlay title={t("Weigh-in")} subtitle={formatEntryDate(entry.date)} onClose={onClose}>
            <form className="weigh-in-form" onSubmit={save} noValidate>
                <div className="log-weight-fields">
                    <Field label={t("Weight")}>
                        <Input suffix="kg" type="text" inputMode="decimal" autoComplete="off" aria-label={t("Weight in kg")} value={weight} onChange={e => setWeight(e.target.value)} />
                    </Field>
                    <Field label={<>{t("Body fat")}{" "}<em>{t("optional")}</em></>}>
                        <Input suffix="%" type="text" inputMode="decimal" autoComplete="off" aria-label={t("Body fat in percent")} value={bodyFat} onChange={e => setBodyFat(e.target.value)} placeholder="—" />
                    </Field>
                </div>
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <SheetActions>
                    {confirm ? (
                        <>
                            <span className="weigh-in-confirm">{t("Delete this weigh-in?")}</span>
                            <Button variant="secondary" onClick={() => setConfirm(false)} disabled={busy}>{t("Keep")}</Button>
                            <Button variant="danger" onClick={() => void run(() => deleteBody(entry.date), t("Couldn't delete"))} disabled={busy}>{t("Delete")}</Button>
                        </>
                    ) : (
                        <>
                            <Button variant="secondary" onClick={() => setConfirm(true)} disabled={busy}>{t("Delete")}</Button>
                            <Button variant="primary" type="submit" disabled={busy}>{busy ? t("Saving…") : t("Save")}</Button>
                        </>
                    )}
                </SheetActions>
            </form>
        </Overlay>
    );
}

export default WeighInDialog;
