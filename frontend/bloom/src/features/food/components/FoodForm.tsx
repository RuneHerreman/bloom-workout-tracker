import { useEffect, useState, type FormEvent } from "react";
import { Plus, ScanBarcode, X } from "../../../components/icons/index.tsx";
import type { FoodBody, FoodData, NutrientData, ServingSizeData } from "../types.ts";
import { getNutrients } from "../api.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { parseAmount } from "../foodMath.ts";
import { ICON_GROUPS, iconFor } from "../foodIcons.ts";
import { FoodIcon } from "./FoodIcon.tsx";
import NumberField from "./NumberField.tsx";
import BarcodeScanner from "./BarcodeScanner.tsx";
import { canScanBarcodes, isBarcode } from "../barcode.ts";
import Segmented from "../../../components/general/Segmented.tsx";
import {t} from "../../../i18n/index.ts";

/** Starting values for a new food, e.g. a product from the food database with gaps (null = not known). */
export interface FoodDraft {
    name: string;
    brand: string | null;
    per100G: {
        kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null; fibreG?: number | null;
        other?: Record<string, number> | null;
    };
    servings: ServingSizeData[];
    icon?: string | null;
    barcodes?: string[] | null;
}

interface FoodFormProps {
    /** The food to change; empty for a new one. */
    food?: FoodData;
    /** Starting values for a new food. */
    draft?: FoodDraft;
    /** A note above the form, e.g. what the food database didn't have. */
    notice?: string;
    /** Prefills the name of a new food (what was typed in the search). */
    initialName?: string;
    /** Prefills the barcode of a new food (a scan the food databases didn't know). */
    initialBarcode?: string;
    onSave: (body: FoodBody) => Promise<void>;
    onCancel: () => void;
    /** Deletes the food being edited. Entries already logged keep their numbers. */
    onDelete?: () => Promise<void>;
}

type Step = "build" | "basis" | "nutrition";
const STEPS: Step[] = ["build", "basis", "nutrition"];
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** The groups "More nutrients" shows, in order; energy and the macros have their own fields above. */
const MORE_GROUPS: { group: NutrientData["group"]; title: string }[] = [
    { group: "Carbs", title: t("Carbs") }, { group: "Fat", title: t("Fat") }, { group: "Protein", title: t("Protein") },
    { group: "Vitamins", title: t("Vitamins") }, { group: "Minerals", title: t("Minerals") }, { group: "Other", title: t("Other") },
];

/**
 * A food in three steps, like MacroFactor's: what it is (picture, name, brand), what the values on the label are for
 * (a serving or 100 g), then the values. Values per serving are turned into values per 100 g, which is what's stored.
 */
function FoodForm({ food, draft, notice, initialName = "", initialBarcode, onSave, onCancel, onDelete }: FoodFormProps) {
    const start: FoodDraft | undefined = food ?? draft;
    // A product from the food database already has its name and values per 100 g: open on the values (what's missing).
    const [step, setStep] = useState<Step>(draft ? "nutrition" : "build");
    const [picking, setPicking] = useState(false);
    const [icon, setIcon] = useState<string | null>(start?.icon ?? null);
    const [name, setName] = useState(start?.name ?? initialName);
    const [brand, setBrand] = useState(start?.brand ?? "");
    // A new food starts on "serving", MacroFactor's default; one with values per 100 g already keeps 100 g.
    const [basis, setBasis] = useState<"serving" | "100g">(start ? "100g" : "serving");
    const [servingGrams, setServingGrams] = useState("");
    const [servingCount, setServingCount] = useState("1");
    const [servingName, setServingName] = useState("portion");
    const [kcal, setKcal] = useState(str(start?.per100G.kcal));
    const [protein, setProtein] = useState(str(start?.per100G.proteinG));
    const [carbs, setCarbs] = useState(str(start?.per100G.carbsG));
    const [fat, setFat] = useState(str(start?.per100G.fatG));
    const [fibre, setFibre] = useState(str(start?.per100G.fibreG));
    const [other, setOther] = useState<Record<string, string>>(
        () => Object.fromEntries(Object.entries(start?.per100G.other ?? {}).map(([k, v]) => [k, String(v)])));
    const detailed = usePreferences().preferences.loggingAids.detailedNutrients;
    const [catalog, setCatalog] = useState<NutrientData[] | null>(null);
    useEffect(() => {
        if (!detailed) return;
        let live = true;
        getNutrients().then(list => { if (live) setCatalog(list); }).catch(() => { /* no list: energy and macros still work */ });
        return () => { live = false; };
    }, [detailed]);
    const [servings, setServings] = useState(start?.servings.map(s => ({ name: s.name, grams: String(s.grams) })) ?? []);
    const [barcodes, setBarcodes] = useState<string[]>(start?.barcodes ?? (initialBarcode ? [initialBarcode] : []));
    const [barcodeText, setBarcodeText] = useState("");
    const [scanningBarcode, setScanningBarcode] = useState(false);
    const canScan = canScanBarcodes();
    /** The save refused because a barcode is on another food: the body to send again with "move". */
    const [taken, setTaken] = useState<FoodBody | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    const at = STEPS.indexOf(step);
    const grams = parseAmount(servingGrams);
    const count = parseAmount(servingCount);
    // What a serving is called once saved: "portion", or "4 pieces" when a serving is several of something.
    const servingLabel = count && count !== 1 ? `${round1(count)} ${servingName.trim()}` : servingName.trim();

    async function remove() {
        if (!onDelete || saving) return;
        if (!confirmDelete) { setConfirmDelete(true); return; }
        setSaving(true);
        try {
            await onDelete();
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't delete the food, try again."));
            setSaving(false);
        }
    }

    /** Adds the typed (or scanned) code; false when it isn't one. */
    function addBarcode(code: string): boolean {
        const digits = code.replace(/\s/g, "");
        if (!digits) return true;
        if (!isBarcode(digits)) return false;
        setBarcodes(list => (list.includes(digits) || list.length >= 10 ? list : [...list, digits]));
        setBarcodeText("");
        return true;
    }

    /** Checks the step being left; null when it's fine. */
    function problem(s: Step): string | null {
        if (s === "build" && !name.trim()) return t("Give the food a name.");
        // A number typed and not added yet counts, so nobody loses it by pressing Next.
        if (s === "build") return addBarcode(barcodeText) ? null : t("A barcode is 6 to 14 digits.");
        if (s === "basis" && basis === "serving") {
            if (grams === null || Number.isNaN(grams) || grams <= 0) return t("Enter what one serving weighs.");
            if (count === null || Number.isNaN(count) || count <= 0 || !servingName.trim()) return t("Describe the serving, e.g. 1 portion.");
        }
        return null;
    }

    function next() {
        const p = problem(step);
        if (p) { setError(p); return; }
        setError(null);
        setStep(STEPS[at + 1]);
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        if (step !== "nutrition") { next(); return; }
        const values = [kcal, protein, carbs, fat].map(parseAmount);
        if (values.some(v => v === null || Number.isNaN(v))) { setError(t("Fill in calories, protein, carbs and fat.")); return; }
        const fb = parseAmount(fibre);
        if (Number.isNaN(fb)) { setError(t("Fibre must be a number, or left empty.")); return; }
        // Per serving → per 100 g.
        const factor = basis === "serving" && grams ? 100 / grams : 1;
        const [k, p, c, f] = (values as number[]).map(v => round1(v * factor));
        const fibre100 = fb == null ? null : round1(fb * factor);
        const other100: Record<string, number> = {};
        for (const [key, text] of Object.entries(other)) {
            const v = parseAmount(text);
            if (v === null) continue;
            if (Number.isNaN(v)) { setError(t("{value} must be a number, or left empty.", { value: catalog?.find(n => n.key === key)?.name ?? key })); return; }
            other100[key] = round2(v * factor);
        }
        if (k > 900 || p + c + f > 105) {
            setError(basis === "serving"
                ? t("That's more than 900 kcal or 100 g of macros per 100 g: check the serving weight.")
                : t("Per 100 g a food has at most 900 kcal and 100 g of protein, carbs and fat together."));
            return;
        }
        const extra = servings.filter(s => s.name.trim() || s.grams.trim()).map(s => ({ name: s.name.trim(), grams: parseAmount(s.grams) }));
        if (extra.some(s => !s.name || s.grams === null || Number.isNaN(s.grams) || s.grams <= 0)) {
            setError(t("Each serving size needs a name and its weight in grams."));
            return;
        }
        const portions = [
            ...(basis === "serving" && grams ? [{ name: servingLabel, grams }] : []),
            ...extra.map(s => ({ name: s.name, grams: s.grams as number })),
        ].filter((s, i, all) => all.findIndex(o => o.name.toLowerCase() === s.name.toLowerCase()) === i);

        await send({
            name: name.trim(),
            brand: brand.trim() || null,
            per100G: { kcal: k, proteinG: p, carbsG: c, fatG: f, fibreG: fibre100, other: other100 },
            servings: portions,
            icon,
            barcodes,
        });
    }

    async function send(body: FoodBody) {
        setError(null);
        setTaken(null);
        setSaving(true);
        try {
            await onSave(body);
        } catch (err) {
            const e = err as { error?: string; status?: number };
            // The barcode is on another of your foods: say which, and offer to move it here.
            if (e?.status === 409) setTaken(body);
            setError(e?.error ?? t("Couldn't save the food, try again."));
            setSaving(false);
        }
    }

    if (scanningBarcode) {
        return <BarcodeScanner onCancel={() => setScanningBarcode(false)} onDetected={code => { addBarcode(code); setScanningBarcode(false); }} />;
    }

    if (picking) {
        return <IconPicker current={icon ?? iconFor(name)} onPick={i => { setIcon(i); setPicking(false); }} onCancel={() => setPicking(false)} />;
    }

    const per = basis === "serving" ? t("per {value}{value2}", { value: servingLabel || t("serving"), value2: grams ? ` (${round1(grams)} g)` : "" }) : t("per 100 g");

    return (
        <form className="food-form food-sheet-form food-wizard" onSubmit={submit} noValidate>
            <div className="food-wizard-progress" role="progressbar" aria-label={t("Steps")} aria-valuemin={1} aria-valuemax={3} aria-valuenow={at + 1}>
                <span style={{ width: `${((at + 1) / STEPS.length) * 100}%` }} />
            </div>
            {notice && <p className="food-notice" role="status">{notice}</p>}

            {step === "build" && (
                <>
                    <h3 className="food-wizard-title">{food ? t("Edit your food") : t("Build your food")}</h3>
                    <div className="food-wizard-field">
                        <span className="food-wizard-label">{t("Food icon")}</span>
                        <div className="food-icon-card">
                            <FoodIcon name={name} icon={icon} size={32} />
                            <span className="food-icon-card-text">
                                <span>{name.trim() || t("Custom food")}</span>
                                <span className="food-muted">{brand.trim() || t("Brand unknown")}</span>
                            </span>
                            <button type="button" className="food-chip-btn" onClick={() => setPicking(true)}>{t("Edit icon")}</button>
                        </div>
                    </div>
                    <label className="tool-field food-wizard-field">
                        <span className="food-wizard-label">{t("Food name")}{" "}<em>{t("Required")}</em></span>
                        <input type="text" value={name} maxLength={120} placeholder={t("Enter food name")} onChange={e => setName(e.target.value)} autoFocus />
                    </label>
                    <label className="tool-field food-wizard-field">
                        <span className="food-wizard-label">{t("Brand name")}</span>
                        <input type="text" value={brand} maxLength={80} placeholder={t("Enter brand name")} onChange={e => setBrand(e.target.value)} />
                    </label>
                    {!food?.recipe && (
                        <div className="food-wizard-field">
                            <label className="food-wizard-label" htmlFor="food-barcode-input">{t("Barcode")}</label>
                            {barcodes.length > 0 && (
                                <ul className="food-barcodes" aria-label={t("Barcodes")}>
                                    {barcodes.map(code => (
                                        <li key={code} className="food-barcode">
                                            <span>{code}</span>
                                            <button type="button" className="food-icon-btn" aria-label={t("Remove barcode {code}", { code })}
                                                onClick={() => setBarcodes(list => list.filter(c => c !== code))}>
                                                <X size={15} aria-hidden />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <div className="tool-field food-barcode-add">
                                <input id="food-barcode-input" type="text" inputMode="numeric" value={barcodeText} maxLength={20}
                                    placeholder={canScan ? t("Scan or type the number") : t("Type the number under the bars")}
                                    onChange={e => setBarcodeText(e.target.value)}
                                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (!addBarcode(barcodeText)) setError(t("A barcode is 6 to 14 digits.")); } }} />
                                {canScan && (
                                    <button type="button" className="food-chip-btn food-barcode-scan" onClick={() => setScanningBarcode(true)}>
                                        <ScanBarcode size={17} aria-hidden />{" "}{t("Scan")}
                                    </button>
                                )}
                            </div>
                            <span className="food-field-hint">{t("Scanning it later finds this food first, before the food databases.")}</span>
                        </div>
                    )}
                </>
            )}

            {step === "basis" && (
                <>
                    <h3 className="food-wizard-title">{t("What will you be entering nutrition for?")}</h3>
                    <Segmented label={t("Values are for")} fill value={basis} onChange={setBasis}
                        options={[{ value: "serving", label: t("Serving") }, { value: "100g", label: "100 g" }]} />
                    {basis === "serving" ? (
                        <>
                            <h4 className="food-wizard-subtitle">{t("Describe this serving")}</h4>
                            <div className="food-wizard-field">
                                <NumberField label={t("Serving weight")} unit="g" value={servingGrams} onChange={setServingGrams} placeholder={t("Enter serving weight")}
                                    hint={t("With the weight, you can log this food in grams too.")} />
                            </div>
                            <div className="food-wizard-field">
                                <span className="food-wizard-label" id="food-serving-size">{t("Serving size")}{" "}<em>{t("Required")}</em></span>
                                <div className="food-serving-size" role="group" aria-labelledby="food-serving-size">
                                    <label className="tool-field">
                                        <span className="sr-only">{t("How many")}</span>
                                        <input type="text" inputMode="decimal" value={servingCount} onChange={e => setServingCount(e.target.value)} />
                                    </label>
                                    <label className="tool-field">
                                        <span className="sr-only">{t("Serving name")}</span>
                                        <input type="text" value={servingName} maxLength={40} onChange={e => setServingName(e.target.value)} />
                                    </label>
                                </div>
                                <span className="food-field-hint">{t("If a serving is 4 pieces, enter 4 and “pieces”.")}</span>
                            </div>
                        </>
                    ) : (
                        <fieldset className="food-fieldset food-wizard-field">
                            <legend>{t("Serving sizes")}<em>{t("optional")}</em></legend>
                            {servings.map((s, i) => (
                                <div key={i} className="food-serving-row">
                                    <label className="tool-field">
                                        <span className="sr-only">{t("Serving name")}</span>
                                        <input type="text" value={s.name} maxLength={40} placeholder={t("slice")}
                                            onChange={e => setServings(list => list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                                    </label>
                                    <label className="tool-field">
                                        <span className="sr-only">{t("Grams per serving")}</span>
                                        <span className="tool-input-unit">
                                            <input type="text" inputMode="decimal" value={s.grams} placeholder="30"
                                                onChange={e => setServings(list => list.map((x, j) => (j === i ? { ...x, grams: e.target.value } : x)))} />
                                            <span aria-hidden>g</span>
                                        </span>
                                    </label>
                                    <button type="button" className="food-icon-btn" aria-label={t("Remove serving {value}", { value: s.name || i + 1 })}
                                        onClick={() => setServings(list => list.filter((_, j) => j !== i))}>
                                        <X size={15} />
                                    </button>
                                </div>
                            ))}
                            {servings.length < 10 && (
                                <button type="button" className="food-text-btn" onClick={() => setServings(list => [...list, { name: "", grams: "" }])}>
                                    <Plus size={14} aria-hidden />{" "}{t("Add a serving size")}
                                </button>
                            )}
                        </fieldset>
                    )}
                </>
            )}

            {step === "nutrition" && (
                <>
                    <h3 className="food-wizard-title">{t("Nutrition facts")}</h3>
                    <p className="food-muted food-wizard-per">{t("Values {per}", { per })}</p>
                    <div className="food-facts-fields">
                        <NumberField label={t("Calories")} unit="kcal" value={kcal} onChange={setKcal} autoFocus />
                        <NumberField label={t("Protein")} unit="g" value={protein} onChange={setProtein} />
                        <NumberField label={t("Fat")} unit="g" value={fat} onChange={setFat} />
                        <NumberField label={t("Carbs")} unit="g" value={carbs} onChange={setCarbs} />
                        <NumberField label={t("Fibre")} note={t("optional")} unit="g" value={fibre} onChange={setFibre} placeholder="—" />
                    </div>
                    {detailed && catalog && (
                        <MoreNutrients catalog={catalog} values={other} onChange={(key, v) => setOther(o => ({ ...o, [key]: v }))} />
                    )}
                </>
            )}

            {confirmDelete && <p className="tool-hint" role="status">{t("Entries you already logged keep their numbers. Tap again to delete.")}</p>}
            <div className="food-sheet-foot">
                {/* In the bar, so a refusal shows wherever the long nutrient list is scrolled to. */}
                {error && <p className="food-error" role="alert">{error}</p>}
                {taken && (
                    <button type="button" className="food-text-btn food-barcode-move" disabled={saving}
                        onClick={() => void send({ ...taken, moveBarcodes: true })}>
                        {t("Move the barcode to this food")}
                    </button>
                )}
                <div className="food-foot-buttons food-foot-stack">
                    {step === "nutrition" ? (
                        <button type="submit" className="button-component green food-primary" disabled={saving}>
                            {saving ? t("Saving…") : food ? t("Save food") : t("Add food")}
                        </button>
                    ) : (
                        <button type="submit" className="button-component green food-primary">{t("Next")}</button>
                    )}
                    <div className="food-wizard-secondary">
                        {onDelete && (
                            <button type="button" className="food-text-btn food-danger" onClick={remove} disabled={saving}>
                                {confirmDelete ? t("Delete for good") : t("Delete food")}
                            </button>
                        )}
                        <button type="button" className="food-text-btn" onClick={at === 0 ? onCancel : () => { setError(null); setStep(STEPS[at - 1]); }}>
                            {at === 0 ? t("Cancel") : t("Back")}
                        </button>
                    </div>
                </div>
            </div>
        </form>
    );
}

/**
 * Every other nutrient the label lists, grouped like the breakdown (sugars under carbs, omega-3 under polyunsaturated),
 * all optional: an empty field is unknown, not zero. Always shown, a heading per group.
 */
function MoreNutrients({ catalog, values, onChange }: { catalog: NutrientData[]; values: Record<string, string>; onChange: (key: string, value: string) => void }) {
    const depth = (n: NutrientData): number => {
        const parent = n.parent ? catalog.find(p => p.key === n.parent) : undefined;
        return parent && !parent.core ? depth(parent) + 1 : 0;
    };
    return (
        <section className="food-more-nutrients" aria-labelledby="food-more-nutrients-title">
            <div className="food-more-nutrients-head">
                <h4 id="food-more-nutrients-title" className="food-wizard-subtitle">{t("More nutrients")}</h4>
                <span>{t("All optional")}</span>
            </div>
            {MORE_GROUPS.map(({ group, title }) => {
                const list = catalog.filter(n => n.group === group && !n.core);
                if (list.length === 0) return null;
                return (
                    <fieldset key={group} className="food-nutrient-group">
                        <legend>{title}</legend>
                        {list.map(n => (
                            <div key={n.key} className={`food-nutrient-field depth-${Math.min(depth(n), 2)}`}>
                                <NumberField label={n.name} unit={n.unit} value={values[n.key] ?? ""} placeholder="—"
                                    onChange={v => onChange(n.key, v)} />
                            </div>
                        ))}
                    </fieldset>
                );
            })}
        </section>
    );
}

/** MacroFactor's icon picker: the pictures by group, one picked, then Select. */
export function IconPicker({ current, onPick, onCancel }: { current: string | null; onPick: (icon: string | null) => void; onCancel: () => void }) {
    const [group, setGroup] = useState<string>("All");
    const [chosen, setChosen] = useState<string | null>(current);
    const shown = group === "All" ? ICON_GROUPS.flatMap(g => g.icons) : ICON_GROUPS.find(g => g.name === group)?.icons ?? [];
    return (
        <div className="food-form food-sheet-form food-icon-picker">
            <h3 className="food-wizard-title">{t("Choose icon")}</h3>
            <div className="food-tabs" role="tablist" aria-label={t("Icon groups")}>
                {["All", ...ICON_GROUPS.map(g => g.name)].map(g => (
                    <button key={g} type="button" role="tab" aria-selected={group === g} className="food-tab" onClick={() => setGroup(g)}>{g}</button>
                ))}
            </div>
            <div className="food-icon-grid" role="radiogroup" aria-label={t("Icons")}>
                {shown.map(i => (
                    <button key={i} type="button" role="radio" aria-checked={chosen === i} aria-label={i} className="food-icon-option" onClick={() => setChosen(i)}>
                        <span aria-hidden>{i}</span>
                    </button>
                ))}
            </div>
            <div className="food-sheet-foot">
                <div className="food-foot-buttons food-foot-stack">
                    <button type="button" className="button-component green food-primary" onClick={() => onPick(chosen)}>{t("Select icon")}</button>
                    <button type="button" className="food-text-btn" onClick={onCancel}>{t("Cancel")}</button>
                </div>
            </div>
        </div>
    );
}

export default FoodForm;
