import { useState, type FormEvent } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { FoodEntryData } from "../types.ts";
import { createSavedMeal } from "../api.ts";
import { copyFoodEntries } from "../outbox.ts";
import DatePicker from "../../../components/ui/DatePicker.tsx";
import {t} from "../../../i18n/index.ts";
import {tn} from "../../../i18n/index.ts";

interface CopySaveDialogProps {
    /** The day shown (yyyy-MM-dd). */
    date: string;
    today: string;
    /** The entries to copy or save (only ones the server has: pending ones aren't known to it yet). */
    entries: readonly FoodEntryData[];
    /** They are the whole day: copy and save the day as it is on the server. */
    all: boolean;
    onClose: () => void;
    /** After a copy: the date it went to, and whether the server has it already. */
    onCopied: (to: string, status: "synced" | "queued") => void;
    onSaved: (name: string) => void;
}

/** Copy entries (or the day) to another date, or save them as a meal to log again in one tap. */
function CopySaveDialog({ date, today, entries, all, onClose, onCopied, onSaved }: CopySaveDialogProps) {
    const [to, setTo] = useState(today);
    const [name, setName] = useState("");
    const [busy, setBusy] = useState<"copy" | "save" | null>(null);
    const [error, setError] = useState<string | null>(null);
    const what = all ? t("day") : entries.length === 1 ? t("entry") : t("entries");
    const entryIds = all ? null : entries.map(e => e.id);

    async function copy(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) { setError(t("Pick a day.")); return; }
        setError(null);
        setBusy("copy");
        try {
            onCopied(to, (await copyFoodEntries(date, to, entries, all)).status);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't copy, try again."));
            setBusy(null);
        }
    }

    async function save(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        if (!name.trim()) { setError(t("Give the meal a name.")); return; }
        setError(null);
        setBusy("save");
        try {
            const saved = await createSavedMeal({ name: name.trim(), date, entryIds });
            onSaved(saved.name);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save the meal, try again."));
            setBusy(null);
        }
    }

    return (
        <Overlay title={all ? t("Copy or save the day") : t("Copy or save")} subtitle={tn(entries.length, "{count} entry", "{count} entries")}
            onClose={onClose} panelClassName="food-dialog">
            <form className="food-form" onSubmit={copy} noValidate>
                <div className="food-action-row">
                    <div className="tool-field">
                        <span aria-hidden>{t("Copy")}{" "}{all ? t("the day") : t("the {what}", { what })}{" "}{t("to")}</span>
                        <DatePicker value={to} required onChange={setTo} aria-label={all ? t("Copy the day to") : t("Copy the {what} to", { what })} />
                    </div>
                    <button type="submit" className="button-component green food-primary" disabled={!!busy}>
                        {busy === "copy" ? t("Copying…") : t("Copy")}
                    </button>
                </div>
                <p className="tool-hint">{t("New entries with your foods' current values;")}{" "}{all ? t("this day stays") : t("these stay")}{" "}{t("as")}{" "}{all ? t("it is") : t("they are")}.</p>
            </form>

            <form className="food-form food-save-meal" onSubmit={save} noValidate>
                    <div className="food-action-row">
                        <label className="tool-field">
                            <span>{t("Save as a meal")}</span>
                            <input type="text" value={name} maxLength={60} placeholder={t("Usual breakfast")}
                                onChange={e => setName(e.target.value)} />
                        </label>
                        <button type="submit" className="button-component modern food-primary" disabled={!!busy}>
                            {busy === "save" ? t("Saving…") : t("Save")}
                        </button>
                    </div>
                    <p className="tool-hint">{t("Log it again in one tap from Add.")}</p>
                </form>

            {error && <p className="food-error" role="alert">{error}</p>}
        </Overlay>
    );
}

export default CopySaveDialog;
