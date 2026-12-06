import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ChevronLeft, CookingPot, Pencil, Plus, ScanBarcode, Search, X } from "lucide-react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type {
    DatabaseFoodBody, FoodData, ProductData, RecentFoodData, SavedMealData, SearchFoodsOutput,
} from "../../../assets/js/data/apiTypes.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import {
    createFood, deleteFood, deleteSavedMeal, getFoods, getRecentFoods, getSavedMeals, saveDatabaseFood, searchFoods, updateFood,
} from "../api.ts";
import { canScanBarcodes, isBarcode } from "../barcode.ts";
import { logSavedMeal, saveFoodEntry } from "../outbox.ts";
import { describeAmount, formatKcal, gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "../foodMath.ts";
import RecipeForm from "./RecipeForm.tsx";
import AmountFields from "./AmountFields.tsx";
import BarcodeScanner from "./BarcodeScanner.tsx";
import FoodForm from "./FoodForm.tsx";
import NumberField from "./NumberField.tsx";
import NutrientLine from "./NutrientLine.tsx";

interface AddFoodDialogProps {
    date: string;
    /** Open on quick add instead of the food list. */
    startWithQuickAdd?: boolean;
    onClose: () => void;
    /** After a save: `synced` when the server has it, `queued` when it waits on the device. */
    onLogged: (status: "synced" | "queued") => void;
}

type Step =
    | { kind: "pick" }
    | { kind: "new" }
    | { kind: "scan" }
    | { kind: "product"; product: ProductData }
    | { kind: "amount"; food: FoodData; last?: RecentFoodData }
    | { kind: "edit"; food: FoodData }
    | { kind: "recipe"; food?: FoodData };

/** What the online search last answered for a query; `result` null = the food database couldn't be reached. */
type OnlineSearch = { query: string; result: SearchFoodsOutput | null };

const SEARCH_DELAY_MS = 350;
const NUTRIENT_NAMES = { kcal: "calories", proteinG: "protein", carbsG: "carbs", fatG: "fat" } as const;

const matches = (f: FoodData, q: string) =>
    isBarcode(q) ? f.externalId === q : f.name.toLowerCase().includes(q) || (f.brand?.toLowerCase().includes(q) ?? false);

/** A product's values as a request; only called for complete products or after the user filled in the gaps. */
function productBody(p: ProductData): DatabaseFoodBody {
    const n = p.per100G;
    return {
        barcode: p.barcode, name: p.name, brand: p.brand, servings: p.servings,
        per100G: { kcal: n.kcal ?? 0, proteinG: n.proteinG ?? 0, carbsG: n.carbsG ?? 0, fatG: n.fatG ?? 0, fibreG: n.fibreG },
    };
}

/** "Open Food Facts has no calories for this product." or a hint that the values look off. */
function productNotice(p: ProductData): string {
    const missing = (Object.keys(NUTRIENT_NAMES) as (keyof typeof NUTRIENT_NAMES)[])
        .filter(k => p.per100G[k] == null).map(k => NUTRIENT_NAMES[k]);
    if (missing.length === 0) return "Some values from Open Food Facts look off. Check them against the label before saving.";
    const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`;
    return `Open Food Facts has no ${list} for this product. Fill in what's missing from the label.`;
}

/** Pick one of your foods, a product from Open Food Facts (search or barcode) or make one, then say how much; or quick add. */
function AddFoodDialog({ date, startWithQuickAdd = false, onClose, onLogged }: AddFoodDialogProps) {
    const [tab, setTab] = useState<"foods" | "quick">(startWithQuickAdd ? "quick" : "foods");
    const [step, setStep] = useState<Step>({ kind: "pick" });
    const [foods, setFoods] = useState<FoodData[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const [online, setOnline] = useState<OnlineSearch | null>(null);
    const [saving, setSaving] = useState<string | null>(null);
    const [pickError, setPickError] = useState<string | null>(null);
    const [savedMeals, setSavedMeals] = useState<SavedMealData[]>([]);
    const [recent, setRecent] = useState<RecentFoodData[] | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
    const scanning = useMemo(canScanBarcodes, []);
    const recentFirst = usePreferences().preferences.loggingAids.recentFoodsFirst;

    useEffect(() => {
        getFoods().then(setFoods).catch(e => { setFoods([]); setLoadError((e as { error?: string })?.error ?? "Couldn't load your foods."); });
        getSavedMeals().then(setSavedMeals).catch(() => {});
    }, []);

    // What was eaten lately, unless "Recent foods first" is off.
    useEffect(() => {
        if (!recentFirst) return;
        let live = true;
        getRecentFoods(localToday())
            .then(foods => { if (live) setRecent(foods); })
            .catch(() => { if (live) setRecent([]); });
        return () => { live = false; };
    }, [recentFirst]);

    const q = query.trim().toLowerCase();

    // Open Food Facts (through the server) once typing pauses. Offline, own foods are all there is.
    useEffect(() => {
        if (q.length < 2) return;
        let live = true;
        const timer = window.setTimeout(() => {
            if (!navigator.onLine) { setOnline({ query: q, result: null }); return; }
            searchFoods(q)
                .then(result => { if (live) setOnline({ query: q, result }); })
                .catch(() => { if (live) setOnline({ query: q, result: null }); });
        }, SEARCH_DELAY_MS);
        return () => { live = false; window.clearTimeout(timer); };
    }, [q]);

    const current = q.length >= 2 && online?.query === q ? online : null;
    const searching = q.length >= 2 && !current;
    const unavailable = !!current && (current.result === null || current.result.onlineUnavailable);
    const products = current?.result?.products ?? [];

    const own = useMemo(() => {
        const local = (foods ?? []).filter(f => !q || matches(f, q));
        const fromServer = (current?.result?.foods ?? []).filter(f => !local.some(l => l.id === f.id));
        return [...local, ...fromServer];
    }, [foods, q, current]);

    const recents = recentFirst && !q ? recent ?? [] : [];
    const meals = savedMeals.filter(m => !q || m.name.toLowerCase().includes(q));

    async function logMeal(saved: SavedMealData) {
        if (saving) return;
        setPickError(null);
        setSaving(saved.id);
        try {
            onLogged((await logSavedMeal(date, saved.id, saved.items)).status);
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? "Couldn't log that meal, try again.");
            setSaving(null);
        }
    }

    async function removeMeal(saved: SavedMealData) {
        if (confirmDelete !== saved.id) { setConfirmDelete(saved.id); return; }
        setConfirmDelete(null);
        try {
            await deleteSavedMeal(saved.id);
            setSavedMeals(list => list.filter(m => m.id !== saved.id));
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? "Couldn't delete that meal, try again.");
        }
    }

    async function pickProduct(product: ProductData) {
        if (saving) return;
        if (!product.complete) { setStep({ kind: "product", product }); return; }
        setPickError(null);
        setSaving(product.barcode);
        try {
            const food = await saveDatabaseFood(productBody(product));
            setFoods(list => (list?.some(f => f.id === food.id) ? list : [...(list ?? []), food]));
            setStep({ kind: "amount", food });
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? "Couldn't save that product, try again.");
        } finally {
            setSaving(null);
        }
    }

    const title =
        step.kind === "new" ? "New food"
        : step.kind === "recipe" ? (step.food ? `Edit ${step.food.name}` : "New recipe")
        : step.kind === "scan" ? "Scan a barcode"
        : step.kind === "product" ? step.product.name
        : step.kind === "edit" ? `Edit ${step.food.name}`
        : step.kind === "amount" ? step.food.name
        : "Add food";
    const subtitle = step.kind === "amount" ? step.food.brand ?? undefined : step.kind === "product" ? step.product.brand ?? undefined : undefined;
    const typedBarcode = isBarcode(q);

    return (
        <Overlay title={title} subtitle={subtitle} onClose={onClose} panelClassName="food-dialog">
            {step.kind === "pick" && (
                <div className="segmented food-tabs" role="tablist" aria-label="How to add">
                    <button type="button" role="tab" aria-selected={tab === "foods"} className={`segmented-item${tab === "foods" ? " active" : ""}`} onClick={() => setTab("foods")}>Search</button>
                    <button type="button" role="tab" aria-selected={tab === "quick"} className={`segmented-item${tab === "quick" ? " active" : ""}`} onClick={() => setTab("quick")}>Quick add</button>
                </div>
            )}

            {step.kind === "pick" && tab === "foods" && (
                <div className="food-pick">
                    <div className="food-search-row">
                        <label className="food-search">
                            <Search size={15} aria-hidden />
                            <span className="sr-only">Search foods or type a barcode</span>
                            <input type="search" value={query} placeholder="Search foods or type a barcode" autoFocus
                                onChange={e => { setQuery(e.target.value); setPickError(null); }} />
                        </label>
                        {scanning && (
                            <button type="button" className="button-component modern food-scan-btn" onClick={() => setStep({ kind: "scan" })}>
                                <ScanBarcode size={16} aria-hidden /> Scan
                            </button>
                        )}
                    </div>
                    {loadError && <p className="food-error" role="alert">{loadError}</p>}
                    {pickError && <p className="food-error" role="alert">{pickError}</p>}

                    {foods === null ? (
                        <p className="tool-hint">Loading your foods…</p>
                    ) : (
                        <div className="food-pick-results">
                            {recents.length > 0 && (
                                <section aria-label="Recent">
                                    <h3 className="food-pick-heading">Recent</h3>
                                    <ul className="food-pick-list">
                                        {recents.map(r => (
                                            <li key={r.food.id}>
                                                <button type="button" className="food-pick-item" onClick={() => setStep({ kind: "amount", food: r.food, last: r })}>
                                                    <span className="food-pick-name">{r.food.name}{r.food.brand && <span className="food-muted"> · {r.food.brand}</span>}</span>
                                                    <span className="food-muted">
                                                        {describeAmount({ ...r, foodId: r.food.id })} · {formatKcal(nutrientsFor(r.food.per100G, r.grams).kcal)} kcal
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            {meals.length > 0 && (
                                <section aria-label="Saved meals">
                                    <h3 className="food-pick-heading">Saved meals</h3>
                                    <ul className="food-pick-list">
                                        {meals.map(m => (
                                            <li key={m.id} className="food-saved-meal">
                                                <button type="button" className="food-pick-item" disabled={saving === m.id} onClick={() => logMeal(m)}>
                                                    <span className="food-pick-name">{m.name}</span>
                                                    <span className="food-muted">
                                                        {saving === m.id ? "Logging…" : `${m.items.length} ${m.items.length === 1 ? "food" : "foods"} · ${formatKcal(m.totals.kcal)} kcal`}
                                                    </span>
                                                </button>
                                                <button type="button" className={`food-text-btn food-saved-delete${confirmDelete === m.id ? " is-confirming" : ""}`}
                                                    onClick={() => removeMeal(m)} onBlur={() => setConfirmDelete(c => (c === m.id ? null : c))}
                                                    aria-label={confirmDelete === m.id ? `Delete ${m.name}? Tap again` : `Delete ${m.name}`}>
                                                    {confirmDelete === m.id ? "Delete?" : <X size={14} aria-hidden />}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            {own.length > 0 && (
                                <section aria-label="Your foods">
                                    {(products.length > 0 || recents.length > 0 || meals.length > 0) && <h3 className="food-pick-heading">Your foods</h3>}
                                    <ul className="food-pick-list">
                                        {own.map(f => (
                                            <li key={f.id}>
                                                <button type="button" className="food-pick-item" onClick={() => setStep({ kind: "amount", food: f })}>
                                                    <span className="food-pick-name">{f.name}{f.brand && <span className="food-muted"> · {f.brand}</span>}</span>
                                                    <span className="food-muted">{formatKcal(f.per100G.kcal)} kcal / 100 g</span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            {products.length > 0 && (
                                <section aria-label="Open Food Facts">
                                    <h3 className="food-pick-heading">Open Food Facts</h3>
                                    <ul className="food-pick-list">
                                        {products.map(p => (
                                            <li key={p.barcode}>
                                                <button type="button" className="food-pick-item" disabled={saving === p.barcode} onClick={() => pickProduct(p)}>
                                                    <span className="food-pick-name">{p.name}{p.brand && <span className="food-muted"> · {p.brand}</span>}</span>
                                                    <span className="food-muted">
                                                        {saving === p.barcode ? "Saving…" : p.per100G.kcal != null ? `${formatKcal(p.per100G.kcal)} kcal / 100 g` : "values missing"}
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            {own.length === 0 && products.length === 0 && meals.length === 0 && !searching && (
                                <p className="tool-hint food-pick-empty">
                                    {!q ? (foods.length === 0 ? "You have no foods yet. Search Open Food Facts, or add one with its label values." : "")
                                        : typedBarcode && current && !unavailable ? `No product with barcode ${q}. Add it with its label values.`
                                        : `No food matches “${query.trim()}”.`}
                                </p>
                            )}
                        </div>
                    )}

                    <p className="food-online-status" role="status">
                        {searching ? "Searching Open Food Facts…"
                            : unavailable ? "Online search isn't available right now. Your own foods still work."
                            : ""}
                    </p>

                    <div className="food-new-row">
                        <button type="button" className="food-text-btn food-new-btn" onClick={() => setStep({ kind: "new" })}>
                            <Plus size={14} aria-hidden /> New food{q && !typedBarcode && foods?.every(f => f.name.toLowerCase() !== q) ? ` “${query.trim()}”` : ""}
                        </button>
                        <button type="button" className="food-text-btn food-new-btn" onClick={() => setStep({ kind: "recipe" })}>
                            <CookingPot size={14} aria-hidden /> New recipe
                        </button>
                    </div>
                </div>
            )}

            {step.kind === "pick" && tab === "quick" && (
                <QuickAddForm date={date} onLogged={onLogged} onCancel={onClose} />
            )}

            {step.kind === "scan" && (
                <BarcodeScanner
                    onCancel={() => setStep({ kind: "pick" })}
                    onDetected={code => { setQuery(code); setStep({ kind: "pick" }); }}
                />
            )}

            {step.kind === "new" && (
                <FoodForm
                    initialName={typedBarcode ? "" : query.trim()}
                    onCancel={() => setStep({ kind: "pick" })}
                    onSave={async body => {
                        const food = typedBarcode
                            ? await saveDatabaseFood({ ...body, barcode: q })
                            : await createFood(body);
                        setFoods(list => [...(list ?? []), food]);
                        setStep({ kind: "amount", food });
                    }}
                />
            )}

            {step.kind === "product" && (
                <FoodForm
                    draft={{ name: step.product.name, brand: step.product.brand, per100G: step.product.per100G, servings: step.product.servings }}
                    notice={productNotice(step.product)}
                    onCancel={() => setStep({ kind: "pick" })}
                    onSave={async body => {
                        const food = await saveDatabaseFood({ ...body, barcode: step.product.barcode });
                        setFoods(list => (list?.some(f => f.id === food.id) ? list : [...(list ?? []), food]));
                        setStep({ kind: "amount", food });
                    }}
                />
            )}

            {step.kind === "edit" && (
                <FoodForm
                    food={step.food}
                    onCancel={() => setStep({ kind: "amount", food: step.food })}
                    onSave={async body => {
                        const food = await updateFood(step.food.id, body);
                        setFoods(list => (list ?? []).map(f => (f.id === food.id ? food : f)));
                        setStep({ kind: "amount", food });
                    }}
                    onDelete={async () => {
                        await deleteFood(step.food.id);
                        setFoods(list => (list ?? []).filter(f => f.id !== step.food.id));
                        setStep({ kind: "pick" });
                    }}
                />
            )}

            {step.kind === "recipe" && (
                <RecipeForm
                    recipe={step.food}
                    foods={(foods ?? []).filter(f => !f.recipe)}
                    onCancel={() => setStep(step.food ? { kind: "amount", food: step.food } : { kind: "pick" })}
                    onSaved={food => {
                        setFoods(list => (list?.some(f => f.id === food.id) ? list.map(f => (f.id === food.id ? food : f)) : [...(list ?? []), food]));
                        setStep({ kind: "amount", food });
                    }}
                    onDelete={step.food ? async () => {
                        await deleteFood(step.food!.id);
                        setFoods(list => (list ?? []).filter(f => f.id !== step.food!.id));
                        setStep({ kind: "pick" });
                    } : undefined}
                />
            )}

            {step.kind === "amount" && (
                <AmountForm key={step.food.id} food={step.food} last={step.last} date={date} onLogged={onLogged}
                    onBack={() => setStep({ kind: "pick" })}
                    onEdit={() => setStep(step.food.recipe ? { kind: "recipe", food: step.food } : { kind: "edit", food: step.food })} />
            )}
        </Overlay>
    );
}

interface AmountFormProps {
    food: FoodData;
    /** Last time's amount, to start from. */
    last?: RecentFoodData;
    date: string;
    onLogged: (status: "synced" | "queued") => void;
    onBack: () => void;
    onEdit: () => void;
}

function AmountForm({ food, last, date, onLogged, onBack, onEdit }: AmountFormProps) {
    const first = food.servings[0];
    const lastServing = last?.servingName ? food.servings.find(s => s.name === last.servingName) : undefined;
    const [unit, setUnit] = useState<AmountUnit>(
        lastServing ? { kind: "serving", serving: lastServing } : last ? { kind: "grams" } : first ? { kind: "serving", serving: first } : { kind: "grams" });
    const [quantity, setQuantity] = useState(
        lastServing && last?.servingCount ? String(last.servingCount) : last ? String(last.grams) : first ? "1" : "100");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const q = parseAmount(quantity);
    const grams = q !== null && !Number.isNaN(q) && q > 0 ? gramsFor(q, unit) : null;
    const preview = grams !== null ? nutrientsFor(food.per100G, grams) : null;

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        if (grams === null || grams > 10_000) { setError("Enter how much you had."); return; }
        const serving = unit.kind === "serving" ? { servingName: unit.serving.name, servingCount: q } : { servingName: null, servingCount: null };
        setError(null);
        setSaving(true);
        try {
            const result = await saveFoodEntry(date, { foodId: food.id, grams, ...serving }, {
                name: food.name, brand: food.brand, foodId: food.id, grams, ...serving,
                nutrients: preview!, per100G: food.per100G,
            });
            onLogged(result.status);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save, try again.");
            setSaving(false);
        }
    }

    return (
        <form className="food-form" onSubmit={submit} noValidate>
            <p className="food-per100"><span className="food-muted">Per 100 g</span> <NutrientLine n={food.per100G} /></p>
            <AmountFields quantity={quantity} onQuantity={setQuantity} unit={unit} onUnit={u => {
                setUnit(u);
                setQuantity(u.kind === "grams" ? String(grams ?? 100) : "1");
            }} servings={food.servings} />
            <p className="food-preview" aria-live="polite">
                {preview ? <NutrientLine n={preview} /> : <span className="food-muted">Enter an amount to see what it adds.</span>}
            </p>
            {error && <p className="food-error" role="alert">{error}</p>}
            <div className="food-actions">
                <button type="button" className="food-text-btn" onClick={onBack}><ChevronLeft size={14} aria-hidden /> Back</button>
                <button type="button" className="food-text-btn" onClick={onEdit}><Pencil size={14} aria-hidden /> {food.recipe ? "Edit recipe" : "Edit food"}</button>
                <button type="submit" className="button-component green food-primary" disabled={saving}>{saving ? "Saving…" : "Log it"}</button>
            </div>
        </form>
    );
}

interface QuickAddFormProps {
    date: string;
    onLogged: (status: "synced" | "queued") => void;
    onCancel: () => void;
}

function QuickAddForm({ date, onLogged, onCancel }: QuickAddFormProps) {
    const [name, setName] = useState("");
    const [kcal, setKcal] = useState("");
    const [protein, setProtein] = useState("");
    const [carbs, setCarbs] = useState("");
    const [fat, setFat] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        const k = parseAmount(kcal);
        const macros = [protein, carbs, fat].map(v => parseAmount(v) ?? 0);
        if (k === null || Number.isNaN(k)) { setError("Enter the calories."); return; }
        if (macros.some(Number.isNaN)) { setError("Macros must be numbers, or left empty."); return; }
        const nutrients = { kcal: k, proteinG: macros[0], carbsG: macros[1], fatG: macros[2], fibreG: null };
        setError(null);
        setSaving(true);
        try {
            const result = await saveFoodEntry(date, { name: name.trim() || null, nutrients }, {
                name: name.trim() || "Quick add", brand: null, foodId: null, grams: null,
                servingName: null, servingCount: null, nutrients, per100G: null,
            });
            onLogged(result.status);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save, try again.");
            setSaving(false);
        }
    }

    return (
        <form className="food-form" onSubmit={submit} noValidate>
            <label className="tool-field">
                <span>What<em>optional</em></span>
                <input type="text" value={name} maxLength={120} placeholder="Restaurant dinner" onChange={e => setName(e.target.value)} />
            </label>
            <div className="food-macro-fields">
                <NumberField label="Calories" unit="kcal" value={kcal} onChange={setKcal} />
                <NumberField label="Protein" note="optional" unit="g" value={protein} onChange={setProtein} />
                <NumberField label="Carbs" note="optional" unit="g" value={carbs} onChange={setCarbs} />
                <NumberField label="Fat" note="optional" unit="g" value={fat} onChange={setFat} />
            </div>
            {error && <p className="food-error" role="alert">{error}</p>}
            <div className="food-actions">
                <button type="button" className="food-text-btn" onClick={onCancel}>Cancel</button>
                <button type="submit" className="button-component green food-primary" disabled={saving}>{saving ? "Saving…" : "Log it"}</button>
            </div>
        </form>
    );
}

export default AddFoodDialog;
