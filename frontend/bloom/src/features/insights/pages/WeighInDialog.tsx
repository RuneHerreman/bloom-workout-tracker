import { useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import { deleteBody, formatEntryDate, logBody, type BodyEntry } from "../../body/api.ts";
import "../../../assets/css/tools-shared.css";
import "../../body/body.css";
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
                    <label className="tool-field">
                        <span>{t("Weight")}</span>
                        <span className="tool-input-unit">
                            <input type="text" inputMode="decimal" autoComplete="off" aria-label={t("Weight in kg")} value={weight} onChange={e => setWeight(e.target.value)} />
                            <span aria-hidden>kg</span>
                        </span>
                    </label>
                    <label className="tool-field">
                        <span>{t("Body fat")}{" "}<em>{t("optional")}</em></span>
                        <span className="tool-input-unit">
                            <input type="text" inputMode="decimal" autoComplete="off" aria-label={t("Body fat in percent")} value={bodyFat} onChange={e => setBodyFat(e.target.value)} placeholder="—" />
                            <span aria-hidden>%</span>
                        </span>
                    </label>
                </div>
                {error && <p className="log-weight-error" role="alert">{error}</p>}
                <div className="weigh-in-actions">
                    {confirm ? (
                        <>
                            <span className="weigh-in-confirm">{t("Delete this weigh-in?")}</span>
                            <button type="button" className="button-component modern" onClick={() => setConfirm(false)} disabled={busy}>{t("Keep")}</button>
                            <button type="button" className="button-component red" onClick={() => void run(() => deleteBody(entry.date), t("Couldn't delete"))} disabled={busy}>{t("Delete")}</button>
                        </>
                    ) : (
                        <>
                            <button type="button" className="button-component modern weigh-in-delete" onClick={() => setConfirm(true)} disabled={busy}>{t("Delete")}</button>
                            <button type="submit" className="button-component green" disabled={busy}>{busy ? t("Saving…") : t("Save")}</button>
                        </>
                    )}
                </div>
            </form>
        </Overlay>
    );
}

export default WeighInDialog;
