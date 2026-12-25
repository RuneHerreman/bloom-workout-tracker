import Input from "../../../components/ui/Input.tsx";
import Field from "../../../components/ui/Field.tsx";
import Button from "../../../components/ui/Button.tsx";
import TimePicker from "../../../components/ui/TimePicker.tsx";
import { nativeDatePicker } from "../../../components/ui/pickers.ts";
import { useEffect, useState, type FormEvent } from "react";
import { Clock, Copy, Trash2 } from "../../../components/icons/index.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { FoodDayData, FoodEntryData, NutrientsData, NutritionTargetsData, ServingSizeData } from "../types.ts";
import { deleteFoodEntry, getFoods, updateFoodEntry } from "../api.ts";
import { copyFoodEntries } from "../outbox.ts";
import { addNutrients, gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "../foodMath.ts";
import { atTime } from "../timeline.ts";
import AmountFields from "./AmountFields.tsx";
import NumberField from "./NumberField.tsx";
import FoodDetail, { RoundAction } from "./FoodDetail.tsx";
import {t} from "../../../i18n/index.ts";

interface EntryDialogProps {
    date: string;
    entry: FoodEntryData;
    /** The day's targets: how much of each this food is. */
    targets: NutritionTargetsData | null;
    /** What the day adds up to, this entry included. */
    dayTotals: NutrientsData;
    onClose: () => void;
    onChanged: (day: FoodDayData) => void;
    /** After Remove: the day without it (the page offers Undo). */
    onRemoved: (day: FoodDayData) => void;
    /** After "Duplicate": `synced` when the server has the copy, `queued` when it waits on the device. */
    onCopied: (status: "synced" | "queued") => void;
}

const str = (n: number | null | undefined) => (n == null ? "" : String(n));

const clock = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** A logged food: what it holds and how much of the day's targets that is; change how much or when, or remove it. */
function EntryDialog({ date, entry, targets, dayTotals, onClose, onChanged, onRemoved, onCopied }: EntryDialogProps) {
    const [time, setTime] = useState(clock(entry.loggedAt));
    const quick = entry.foodId == null;
    const [error, setError] = useState<string | null>(null);
    const [tried, setTried] = useState(false);
    const [busy, setBusy] = useState(false);

    // Food entries: the portion it was logged in, plus the food's own servings if it still exists.
    const logged: ServingSizeData | null = entry.servingName && entry.servingCount && entry.grams
        ? { name: entry.servingName, grams: Math.round((entry.grams / entry.servingCount) * 10) / 10 }
        : null;
    const [servings, setServings] = useState<ServingSizeData[]>(logged ? [logged] : []);
    const [unit, setUnit] = useState<AmountUnit>(logged ? { kind: "serving", serving: logged } : { kind: "grams" });
    const [quantity, setQuantity] = useState(logged ? str(entry.servingCount) : str(entry.grams));
    useEffect(() => {
        if (quick) return;
        getFoods().then(foods => {
            const food = foods.find(f => f.id === entry.foodId);
            if (food) setServings(list => [...list, ...food.servings.filter(s => !list.some(x => x.name === s.name))]);
        }).catch(() => { /* the logged portion and grams are enough */ });
    }, [quick, entry.foodId]);

    // Quick adds: the totals themselves.
    const [name, setName] = useState(entry.name);
    const [kcal, setKcal] = useState(str(entry.nutrients.kcal));
    const [protein, setProtein] = useState(str(entry.nutrients.proteinG));
    const [carbs, setCarbs] = useState(str(entry.nutrients.carbsG));
    const [fat, setFat] = useState(str(entry.nutrients.fatG));

    const q = parseAmount(quantity);
    const grams = !quick && q !== null && !Number.isNaN(q) && q > 0 ? gramsFor(q, unit) : null;
    const preview = grams !== null && entry.per100G ? nutrientsFor(entry.per100G, grams) : null;
    const quickValues = [kcal, protein, carbs, fat].map(v => parseAmount(v) ?? 0);
    const k = parseAmount(kcal);
    const kcalError = tried && quick && (k === null || Number.isNaN(k)) ? t("Enter the calories.") : null;
    const macroError = (v: string) => (tried && Number.isNaN(parseAmount(v) ?? 0) ? t("Enter a number.") : null);
    const amountError = tried && !quick && (grams === null || grams > 10_000) ? t("Enter how much you had.") : null;
    const shown: NutrientsData = quick
        ? quickValues.some(Number.isNaN) ? entry.nutrients
            : { kcal: quickValues[0], proteinG: quickValues[1], carbsG: quickValues[2], fatG: quickValues[3], fibreG: entry.nutrients.fibreG }
        : preview ?? entry.nutrients;

    async function save(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        let body;
        if (quick) {
            const macros = [protein, carbs, fat].map(v => parseAmount(v) ?? 0);
            if (k === null || Number.isNaN(k) || macros.some(Number.isNaN)) { setTried(true); return; }
            body = { name: name.trim() || null, nutrients: { kcal: k, proteinG: macros[0], carbsG: macros[1], fatG: macros[2], fibreG: entry.nutrients.fibreG ?? null, other: entry.nutrients.other } };
        } else {
            if (grams === null || grams > 10_000) { setTried(true); return; }
            body = unit.kind === "serving"
                ? { grams, servingName: unit.serving.name, servingCount: q }
                : { grams, servingName: null, servingCount: null };
        }
        const [h, m] = time.split(":").map(Number);
        const moved = time !== clock(entry.loggedAt) && Number.isFinite(h) && Number.isFinite(m);
        setError(null);
        setBusy(true);
        try {
            onChanged((await updateFoodEntry(date, entry.id, { ...body, loggedAt: moved ? atTime(date, h, m).toISOString() : null })).day);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
            setBusy(false);
        }
    }

    async function remove() {
        if (busy) return;
        setBusy(true);
        try {
            onRemoved(await deleteFoodEntry(date, entry.id));
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't remove it, try again."));
            setBusy(false);
        }
    }

    async function duplicate() {
        if (busy) return;
        setBusy(true);
        try {
            onCopied((await copyFoodEntries(date, date, [entry], false)).status);
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't duplicate it, try again."));
            setBusy(false);
        }
    }

    // The rest of the day: what "Day" adds this entry (as edited) to.
    const n = entry.nutrients;
    const rest = addNutrients(dayTotals, { kcal: -n.kcal, proteinG: -n.proteinG, carbsG: -n.carbsG, fatG: -n.fatG, fibreG: null });

    return (
        <Overlay title={entry.name} onClose={onClose} panelClassName="food-dialog food-entry-dialog">
            <FoodDetail bar={
                <span className="log-pill">
                    {nativeDatePicker() && <Clock aria-hidden />}
                    <TimePicker bare required className="log-pill-input" aria-label={t("Eaten at")} value={time} onChange={setTime} />
                </span>
            } name={entry.name} brand={entry.brand} n={shown} day={rest} targets={targets} date={date} onSubmit={save}
                breakdownId={quick ? undefined : "food-entry-nutrients"}
                actions={<>
                    <RoundAction danger icon={<Trash2 size={18} />} label={t("Remove")} onClick={remove} disabled={busy} />
                    <RoundAction icon={<Copy size={18} />} label={t("Duplicate")} onClick={duplicate} disabled={busy} />
                </>}
                foot={<>
                    {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                    {!quick && (
                        <div className="food-entry-fields">
                            <AmountFields quantity={quantity} onQuantity={setQuantity} unit={unit} servings={servings} error={amountError} autoFocus={false}
                                onUnit={u => {
                                    setUnit(u);
                                    setQuantity(u.kind === "grams" ? str(grams ?? entry.grams) : "1");
                                }} />
                        </div>
                    )}
                    <div className="food-foot-buttons">
                        <Button variant="primary" type="submit" disabled={busy}>{busy ? t("Saving…") : t("Save")}</Button>
                    </div>
                </>}>
                {quick && (
                    <>
                        <NumberField label={t("Calories")} unit="kcal" value={kcal} onChange={setKcal} error={kcalError} />
                        <div className="food-macro-fields">
                            <NumberField label={t("Protein")} unit="g" value={protein} onChange={setProtein} error={macroError(protein)} />
                            <NumberField label={t("Fat")} unit="g" value={fat} onChange={setFat} error={macroError(fat)} />
                            <NumberField label={t("Carbs")} unit="g" value={carbs} onChange={setCarbs} error={macroError(carbs)} />
                        </div>
                        <Field label={t("Name")}>
                            <Input type="text" value={name} maxLength={120} onChange={e => setName(e.target.value)} />
                        </Field>
                    </>
                )}
            </FoodDetail>
        </Overlay>
    );
}

export default EntryDialog;
