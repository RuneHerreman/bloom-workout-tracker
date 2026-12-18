import { useEffect, useRef, useState, type FormEvent } from "react";
import { Scale } from "../../components/icons/index.tsx";
import { getBody, logBody, localToday, formatEntryDate, type BodyEntry } from "./api.ts";
import Sheet from "../../components/ui/Sheet.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import "../../assets/css/tools-shared.css";
import "./body.css";
import DatePicker from "../../components/ui/DatePicker.tsx";
import {t} from "../../i18n/index.ts";

const MIN_KG = 20, MAX_KG = 400, MIN_BF = 3, MAX_BF = 70;

/** Accepts "78.4" and "78,4"; empty is null, junk is NaN. */
function parse(v: string): number | null {
    const each = v.trim().replace(",", ".");
    if (each === "") return null;
    return /^\d+(\.\d+)?$/.test(each) ? Number(each) : NaN;
}

const fmt = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

interface LogWeightButtonProps {
    /** Called after a successful save, with the saved day. */
    onLogged?: (entry: BodyEntry) => void;
    /** Extra classes for the trigger, e.g. "hide-on-phone". */
    className?: string;
    /** Open the popover straight away (the phone's + sheet asked for it). */
    initiallyOpen?: boolean;
}

/**
 * "Log weight" with a small popover under it: weight (prefilled with the last one),
 * optional body fat, and the day. Enter saves.
 */
function LogWeightButton({ onLogged, className = "", initiallyOpen = false }: LogWeightButtonProps) {
    const [open, setOpen] = useState(initiallyOpen);
    // Back (the phone gesture) closes it instead of leaving the page.
    const [entries, setEntries] = useState<BodyEntry[] | null>(null);
    const [weight, setWeight] = useState("");
    const [bodyFat, setBodyFat] = useState("");
    const [date, setDate] = useState(localToday);
    const [error, setError] = useState<string | null>(null);
    const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
    const triggerRef = useRef<HTMLButtonElement>(null);
    const weightRef = useRef<HTMLInputElement>(null);

    // "Hide sensitive numbers": don't show or prefill earlier readings; logging still works.
    const hideNumbers = usePreferences().preferences.privacy.hideSensitiveNumbers;
    const last = hideNumbers ? null : entries?.at(-1) ?? null;
    const sameDay = entries?.find(e => e.date === date) ?? null;
    const lastBodyFat = hideNumbers ? null : [...(entries ?? [])].reverse().find(e => e.bodyFatPct != null)?.bodyFatPct ?? null;

    function openPopover() {
        setError(null);
        setState("idle");
        setDate(localToday());
        setBodyFat("");
        setOpen(true);
        getBody()
            .then(list => {
                setEntries(list);
                setWeight(prev => prev || (!hideNumbers && list.at(-1) ? fmt(list.at(-1)!.weightKg) : ""));
            })
            .catch(() => setEntries([]));
    }

    // The prefilled weight arrives with the log; select it so typing replaces it.
    useEffect(() => { if (open && entries) weightRef.current?.select(); }, [open, entries]);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (state === "saving") return;
        const kg = parse(weight), bf = parse(bodyFat);
        if (kg === null || Number.isNaN(kg) || kg < MIN_KG || kg > MAX_KG) { setError(t("Enter a weight between {MIN_KG} and {MAX_KG} kg.", { MIN_KG, MAX_KG })); return; }
        if (bf !== null && (Number.isNaN(bf) || bf < MIN_BF || bf > MAX_BF)) { setError(t("Body fat must be between {MIN_BF} and {MAX_BF}%.", { MIN_BF, MAX_BF })); return; }
        if (!date || date > localToday()) { setError(t("Pick today or an earlier day.")); return; }

        setError(null);
        setState("saving");
        try {
            const entry = await logBody(date, { weightKg: kg, ...(bf !== null ? { bodyFatPct: bf } : {}) });
            setState("saved");
            onLogged?.(entry);
            window.setTimeout(() => setOpen(false), 900);
        } catch (err) {
            setState("idle");
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
        }
    }

    return (
        <div className={`log-weight ${className}`}>
            <button
                ref={triggerRef}
                type="button"
                className="button-component modern log-weight-trigger"
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => (open ? setOpen(false) : openPopover())}
            >
                <Scale size={15} />{" "}{t("Log weight")}
            </button>

            {open && (
                <Sheet title={t("Log weight")}
                    anchor={triggerRef} width={19} onClose={() => setOpen(false)}>
                <form className="log-weight-form" onSubmit={submit} noValidate>
                    {last && <p className="log-weight-last">{t("Last: {value} kg · {value2}", { value: fmt(last.weightKg), value2: formatEntryDate(last.date) })}</p>}

                    <div className="log-weight-fields">
                        <label className="tool-field">
                            <span>{t("Weight")}</span>
                            <span className="tool-input-unit">
                                <input ref={weightRef} type="text" inputMode="decimal" autoComplete="off" aria-label={t("Weight in kg")}
                                    value={weight} onChange={e => setWeight(e.target.value)} placeholder="0" />
                                <span aria-hidden>kg</span>
                            </span>
                        </label>
                        <label className="tool-field">
                            <span>{t("Body fat")}{" "}<em>{t("optional")}</em></span>
                            <span className="tool-input-unit">
                                <input type="text" inputMode="decimal" autoComplete="off" aria-label={t("Body fat in percent")}
                                    value={bodyFat} onChange={e => setBodyFat(e.target.value)}
                                    placeholder={!hideNumbers && sameDay?.bodyFatPct != null ? fmt(sameDay.bodyFatPct) : lastBodyFat != null ? fmt(lastBodyFat) : "—"} />
                                <span aria-hidden>%</span>
                            </span>
                        </label>
                    </div>

                    <div className="tool-field">
                        <span aria-hidden>{t("Day")}</span>
                        <DatePicker value={date} max={localToday()} required onChange={setDate} aria-label={t("Day")} />
                    </div>

                    {sameDay && (
                        <p className="log-weight-note">
                            {t("Replaces {value} kg on this day", { value: fmt(sameDay.weightKg) })}{sameDay.bodyFatPct != null ? t("; body fat stays {value}% unless you enter one", { value: fmt(sameDay.bodyFatPct) }) : ""}.
                        </p>
                    )}
                    {error && <p className="log-weight-error" role="alert">{error}</p>}

                    <div className="log-weight-actions">
                        <button type="button" className="log-weight-cancel" onClick={() => setOpen(false)}>{t("Cancel")}</button>
                        <button type="submit" className="button-component green" disabled={state !== "idle"}>
                            {state === "saved" ? t("Saved") : state === "saving" ? t("Saving…") : t("Save")}
                        </button>
                    </div>
                </form>
                </Sheet>
            )}
        </div>
    );
}

export default LogWeightButton;
