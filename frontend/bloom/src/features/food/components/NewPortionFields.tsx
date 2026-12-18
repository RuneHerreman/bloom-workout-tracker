import { useEffect, useState, type KeyboardEvent } from "react";
import type { ServingSizeData } from "../types.ts";
import { MAX_PORTION_NAME, newPortion } from "../foodMath.ts";
import NumberField from "./NumberField.tsx";
import {t} from "../../../i18n/index.ts";

interface NewPortionFieldsProps {
    /** The portions the food has already. */
    existing: readonly ServingSizeData[];
    /** Adds the portion to the food; rejects when it couldn't be saved. */
    onSave: (portion: ServingSizeData) => Promise<void>;
    onCancel: () => void;
    /** A name to start from ("piece"), with the question that asks for its weight. */
    initialName?: string;
    question?: string;
}

/**
 * A portion for the food being logged ("witte pens", 100 g), in place of the amount. Not a form: it sits inside the
 * amount's form, so Enter saves the portion here instead of logging, and Escape only closes this.
 */
function NewPortionFields({ existing, onSave, onCancel, initialName = "", question }: NewPortionFieldsProps) {
    const [name, setName] = useState(initialName);
    const [grams, setGrams] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    async function save() {
        if (saving) return;
        const result = newPortion(name, grams, existing);
        if ("error" in result) { setError(result.error); return; }
        setError(null);
        setSaving(true);
        try {
            await onSave(result.portion);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save the portion, try again."));
            setSaving(false);
        }
    }

    // Ahead of the sheet's own Escape (a capture listener on the document), which would close everything.
    useEffect(() => {
        function onEscape(e: globalThis.KeyboardEvent) {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            onCancel();
        }
        window.addEventListener("keydown", onEscape, true);
        return () => window.removeEventListener("keydown", onEscape, true);
    }, [onCancel]);

    function onKeyDown(e: KeyboardEvent) {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            void save();
        }
    }

    return (
        <div className="food-new-portion" role="group" aria-label={t("New portion")} onKeyDown={onKeyDown}>
            {question && <p className="food-muted">{question}</p>}
            <div className="food-new-portion-fields">
                <label className="tool-field">
                    <span>{t("Portion name")}</span>
                    <input type="text" value={name} maxLength={MAX_PORTION_NAME} placeholder={t("piece")} autoComplete="off" autoFocus={!initialName}
                        onChange={e => setName(e.target.value)} />
                </label>
                <NumberField label={t("Weight of one")} unit="g" value={grams} onChange={setGrams} placeholder="100" autoFocus={!!initialName} />
            </div>
            {error && <p className="food-error" role="alert">{error}</p>}
            <div className="food-foot-buttons">
                <button type="button" className="button-component modern food-primary" onClick={onCancel}>{t("Cancel")}</button>
                <button type="button" className="button-component green food-primary" disabled={saving} onClick={() => void save()}>
                    {saving ? t("Saving…") : t("Save portion")}
                </button>
            </div>
        </div>
    );
}

export default NewPortionFields;
