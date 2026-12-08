import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BadgeCheck, ChevronLeft, Clock, CookingPot, Pencil, Plus, ScanBarcode, Search, UtensilsCrossed, X } from "lucide-react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { DatabaseFoodBody, FoodData, FoodEntryData, LogFoodEntryBody, NutrientsData, NutritionTargetsData, ProductData, RecentFoodData, SavedMealData, SearchFoodsOutput } from "../types.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import {
    createFood, deleteFood, deleteSavedMeal, getFoods, getRecentFoods, getSavedMeals, saveDatabaseFood, searchFoods, updateFood,
} from "../api.ts";
import { canScanBarcodes, isBarcode } from "../barcode.ts";
import { logSavedMeal, saveFoodEntry } from "../outbox.ts";
import { addNutrients, describeAmount, fill, formatKcal, gramsFor, nutrientsFor, parseAmount, sumNutrients, type AmountUnit } from "../foodMath.ts";
import { atTime, hourLabel } from "../timeline.ts";
import RecipeForm from "./RecipeForm.tsx";
import AmountFields from "./AmountFields.tsx";
import BarcodeScanner from "./BarcodeScanner.tsx";
import FoodForm from "./FoodForm.tsx";
import NumberField from "./NumberField.tsx";
import NutrientLine from "./NutrientLine.tsx";

interface AddFoodDialogProps {
    date: string;
    /** When it's eaten: the timeline hour picked, or now. Can be changed in the sheet. */
    at: Date;
    /** The day's targets and what's logged already, for the running total. */
    targets: NutritionTargetsData | null;
    dayTotals: NutrientsData;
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
    | { kind: "recipe"; food?: FoodData }
    | { kind: "plate" };

/** Something on the plate: what to send, and how it shows meanwhile. Logged together, at the sheet's time. */
export interface PlateItem {
    key: string;
    body: Omit<LogFoodEntryBody, "clientId" | "loggedAt">;
    preview: Omit<FoodEntryData, "id" | "clientId" | "loggedAt">;
}

let plateKeys = 0;
const plateItem = (body: PlateItem["body"], preview: PlateItem["preview"]): PlateItem => ({ key: `p${++plateKeys}`, body, preview });

/** A recent food with last time's amount, ready for the plate. */
function recentItem(r: RecentFoodData): PlateItem {
    const n = nutrientsFor(r.food.per100G, r.grams);
    const serving = { servingName: r.servingName, servingCount: r.servingCount };
    return plateItem({ foodId: r.food.id, grams: r.grams, ...serving },
        { name: r.food.name, brand: r.food.brand, foodId: r.food.id, grams: r.grams, ...serving, nutrients: n, per100G: r.food.per100G });
}

const timeValue = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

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
        externalId: p.externalId, source: p.source, name: p.name, brand: p.brand, servings: p.servings,
        per100G: { kcal: n.kcal ?? 0, proteinG: n.proteinG ?? 0, carbsG: n.carbsG ?? 0, fatG: n.fatG ?? 0, fibreG: n.fibreG },
    };
}

/** Where a database food comes from, as the list and notices name it. */
const sourceName = (p: ProductData) => (p.source === "Generic" ? (p.dataset ?? "The generic food data") : "Open Food Facts");

/** "Open Food Facts has no calories for this product." or a hint that the values look off. */
function productNotice(p: ProductData): string {
    const missing = (Object.keys(NUTRIENT_NAMES) as (keyof typeof NUTRIENT_NAMES)[])
        .filter(k => p.per100G[k] == null).map(k => NUTRIENT_NAMES[k]);
    if (missing.length === 0) return `Some values from ${sourceName(p)} look off. Check them against the label before saving.`;
    const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`;
    return `${sourceName(p)} has no ${list} for this ${p.source === "Generic" ? "food" : "product"}. Fill in what's missing from the label.`;
}

/** Products grouped by source, keeping the server's order: the source of the best match comes first. */
function bySource(products: ProductData[]): { source: ProductData["source"]; items: ProductData[] }[] {
    const groups: { source: ProductData["source"]; items: ProductData[] }[] = [];
    for (const p of products) {
        const group = groups.find(g => g.source === p.source);
        if (group) group.items.push(p); else groups.push({ source: p.source, items: [p] });
    }
    return groups;
}

/** "USDA" for a saved copy of a generic food ("usda:173944"). */
const datasetOf = (f: FoodData) => f.externalId?.split(":")[0]?.toUpperCase() ?? null;

/** The small "verified" mark of a generic food: curated, lab-derived values (USDA). */
function VerifiedMark({ dataset }: { dataset: string | null }) {
    return (
        <span className="food-verified">
            <BadgeCheck size={13} aria-hidden />
            <span className="sr-only">Verified, </span>{dataset ?? "Generic"}
        </span>
    );
}

/**
 * Pick one of your foods, a product from Open Food Facts (search or barcode) or make one, say how much and put it on
 * the plate; or quick add. Log puts everything on the plate in the day at the sheet's time.
 */
function AddFoodDialog({ date, at: initialAt, targets, dayTotals, onClose, onLogged }: AddFoodDialogProps) {
    const [tab, setTab] = useState<"foods" | "quick">("foods");
    const [at, setAt] = useState(initialAt);
    const [plate, setPlate] = useState<PlateItem[]>([]);
    const [logging, setLogging] = useState(false);
    const [plateError, setPlateError] = useState<string | null>(null);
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

    // What you usually eat around this hour, unless "Recent foods first" is off.
    const hour = at.getHours();
    useEffect(() => {
        if (!recentFirst) return;
        let live = true;
        getRecentFoods(localToday(), atTime(date, hour))
            .then(foods => { if (live) setRecent(foods); })
            .catch(() => { if (live) setRecent([]); });
        return () => { live = false; };
    }, [recentFirst, date, hour]);

    const plateTotals = sumNutrients(plate.map(i => i.preview.nutrients));
    const withPlate = addNutrients(dayTotals, plateTotals);

    /** Logs the plate (and `extra`, when given) at the sheet's time, one entry each through the outbox. */
    async function logPlate(extra: PlateItem[] = []): Promise<"synced" | "queued" | null> {
        const items = [...plate, ...extra];
        if (items.length === 0) return "synced";
        setLogging(true);
        setPlateError(null);
        const loggedAt = at.toISOString();
        let queued = false;
        for (const item of items) {
            try {
                const result = await saveFoodEntry(date, { ...item.body, loggedAt }, { ...item.preview, loggedAt });
                if (result.status === "queued") queued = true;
                setPlate(list => list.filter(i => i.key !== item.key));
            } catch (err) {
                setPlate(list => (list.some(i => i.key === item.key) ? list : [...list, item]));
                setPlateError((err as { error?: string })?.error ?? `Couldn't log ${item.preview.name}, try again.`);
                setLogging(false);
                return null;
            }
        }
        setLogging(false);
        return queued ? "queued" : "synced";
    }

    async function logAll(extra: PlateItem[] = []) {
        const status = await logPlate(extra);
        if (status) onLogged(status);
    }

    const addToPlate = (item: PlateItem) => { setPlate(list => [...list, item]); setStep({ kind: "pick" }); setQuery(""); };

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
            const plateStatus = await logPlate();
            if (!plateStatus) { setSaving(null); return; }
            const meal = await logSavedMeal(date, saved.id, saved.items, at.toISOString());
            onLogged(plateStatus === "queued" ? "queued" : meal.status);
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
        setSaving(product.externalId);
        try {
            const food = await saveDatabaseFood(productBody(product));
            setFoods(list => (list?.some(f => f.id === food.id) ? list : [...(list ?? []), food]));
            setStep({ kind: "amount", food });
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? "Couldn't save that food, try again.");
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
        : step.kind === "plate" ? "Your plate"
        : "Add food";
    const subtitle = step.kind === "amount" ? step.food.brand ?? undefined : step.kind === "product" ? step.product.brand ?? undefined : undefined;
    const typedBarcode = isBarcode(q);

    return (
        <Overlay title={title} subtitle={subtitle} onClose={onClose} panelClassName="food-dialog">
            <div className="food-sheet-bar">
                <label className="food-sheet-time">
                    <Clock size={14} aria-hidden />
                    <span className="sr-only">Eaten at</span>
                    <input type="time" value={timeValue(at)} required
                        onChange={e => {
                            const [h, m] = e.target.value.split(":").map(Number);
                            if (Number.isFinite(h) && Number.isFinite(m)) setAt(atTime(date, h, m));
                        }} />
                </label>
                <span className="food-sheet-kcal">
                    {targets && <span className="food-sheet-kcal-bar" aria-hidden><span style={{ width: `${fill(withPlate.kcal, targets.kcal) * 100}%` }} /></span>}
                    <span aria-hidden><b>{formatKcal(withPlate.kcal)}</b>{targets ? ` / ${formatKcal(targets.kcal)}` : " kcal"}</span>
                    <span className="sr-only">{`The day with this plate: ${formatKcal(withPlate.kcal)}${targets ? ` of ${formatKcal(targets.kcal)}` : ""} kcal`}</span>
                </span>
                <button type="button" className={`food-sheet-plate${plate.length ? " has-food" : ""}`} disabled={plate.length === 0}
                    aria-pressed={step.kind === "plate"} onClick={() => setStep(s => (s.kind === "plate" ? { kind: "pick" } : { kind: "plate" }))}>
                    <UtensilsCrossed size={15} aria-hidden /> Plate <span className="food-sheet-count">{plate.length}</span>
                </button>
            </div>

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
                                <section aria-labelledby="food-picks-heading">
                                    <h3 id="food-picks-heading" className="food-pick-heading">
                                        {recents.some(r => r.timesAround > 0) ? `Picks for ${hourLabel(hour)}` : "Recent"}
                                    </h3>
                                    <ul className="food-pick-list">
                                        {recents.map(r => (
                                            <li key={r.food.id} className="food-pick-row">
                                                <button type="button" className="food-pick-item" onClick={() => setStep({ kind: "amount", food: r.food, last: r })}>
                                                    <span className="food-pick-text">
                                                        <span className="food-pick-name">{r.food.name}{r.food.brand && <span className="food-muted"> · {r.food.brand}</span>}</span>
                                                        <span className="food-muted food-pick-amount">{describeAmount({ ...r, foodId: r.food.id })}</span>
                                                    </span>
                                                    <span className="food-muted">{formatKcal(nutrientsFor(r.food.per100G, r.grams).kcal)} kcal</span>
                                                </button>
                                                <button type="button" className="food-pick-quick" aria-label={`Put ${r.food.name}, ${describeAmount({ ...r, foodId: r.food.id })}, on the plate`}
                                                    onClick={() => setPlate(list => [...list, recentItem(r)])}>
                                                    <Plus size={16} aria-hidden />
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
                                                    <span className="food-muted food-pick-meta">
                                                        {f.source === "Generic" && <VerifiedMark dataset={datasetOf(f)} />}
                                                        {formatKcal(f.per100G.kcal)} kcal / 100 g
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            {bySource(products).map(group => (
                                <section key={group.source} aria-label={group.source === "Generic" ? "Generic foods" : "Open Food Facts"}>
                                    <h3 className="food-pick-heading">{group.source === "Generic" ? "Generic foods" : "Open Food Facts"}</h3>
                                    <ul className="food-pick-list">
                                        {group.items.map(p => (
                                            <li key={p.externalId}>
                                                <button type="button" className="food-pick-item" disabled={saving === p.externalId} onClick={() => pickProduct(p)}>
                                                    <span className="food-pick-name">{p.name}{p.brand && <span className="food-muted"> · {p.brand}</span>}</span>
                                                    <span className="food-muted food-pick-meta">
                                                        {p.source === "Generic" && saving !== p.externalId && <VerifiedMark dataset={p.dataset} />}
                                                        {saving === p.externalId ? "Saving…" : p.per100G.kcal != null ? `${formatKcal(p.per100G.kcal)} kcal / 100 g` : "values missing"}
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            ))}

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
                            : unavailable && products.length > 0 ? "Open Food Facts isn't available right now. Generic foods and your own foods still work."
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
                // Keyed on the plate so the form starts empty again once its food is on the plate.
                <QuickAddForm key={plate.length} onAdd={addToPlate} onLog={item => logAll([item])} busy={logging} />
            )}

            {step.kind === "plate" && (
                <PlateView plate={plate} totals={plateTotals} targets={targets} onMore={() => setStep({ kind: "pick" })}
                    onRemove={key => setPlate(list => { const next = list.filter(i => i.key !== key); if (!next.length) setStep({ kind: "pick" }); return next; })} />
            )}

            {(step.kind === "pick" || step.kind === "plate") && plate.length > 0 && (
                <div className="food-plate-bar">
                    {plateError && <p className="food-error" role="alert">{plateError}</p>}
                    <button type="button" className="button-component green food-primary food-plate-log" disabled={logging} onClick={() => logAll()}>
                        {logging ? "Logging…" : `Log ${plate.length} ${plate.length === 1 ? "food" : "foods"} · ${formatKcal(plateTotals.kcal)} kcal`}
                    </button>
                </div>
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
                            ? await saveDatabaseFood({ ...body, externalId: q })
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
                        const food = await saveDatabaseFood({ ...body, externalId: step.product.externalId, source: step.product.source });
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
                <AmountForm key={step.food.id} food={step.food} last={step.last} busy={logging} plateCount={plate.length}
                    onAdd={addToPlate} onLog={item => logAll([item])}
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
    /** Something on the plate is being logged. */
    busy: boolean;
    plateCount: number;
    onAdd: (item: PlateItem) => void;
    /** Log this with whatever is on the plate. */
    onLog: (item: PlateItem) => void;
    onBack: () => void;
    onEdit: () => void;
}

function AmountForm({ food, last, busy, plateCount, onAdd, onLog, onBack, onEdit }: AmountFormProps) {
    const first = food.servings[0];
    const lastServing = last?.servingName ? food.servings.find(s => s.name === last.servingName) : undefined;
    const [unit, setUnit] = useState<AmountUnit>(
        lastServing ? { kind: "serving", serving: lastServing } : last ? { kind: "grams" } : first ? { kind: "serving", serving: first } : { kind: "grams" });
    const [quantity, setQuantity] = useState(
        lastServing && last?.servingCount ? String(last.servingCount) : last ? String(last.grams) : first ? "1" : "100");
    const [error, setError] = useState<string | null>(null);

    const q = parseAmount(quantity);
    const grams = q !== null && !Number.isNaN(q) && q > 0 ? gramsFor(q, unit) : null;
    const preview = grams !== null ? nutrientsFor(food.per100G, grams) : null;

    function item(): PlateItem | null {
        if (grams === null || grams > 10_000) { setError("Enter how much you had."); return null; }
        const serving = unit.kind === "serving" ? { servingName: unit.serving.name, servingCount: q } : { servingName: null, servingCount: null };
        setError(null);
        return plateItem({ foodId: food.id, grams, ...serving },
            { name: food.name, brand: food.brand, foodId: food.id, grams, ...serving, nutrients: preview!, per100G: food.per100G });
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        const it = item();
        if (it) onLog(it);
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
                <button type="button" className="button-component modern food-primary" disabled={busy} onClick={() => { const it = item(); if (it) onAdd(it); }}>
                    Add to plate
                </button>
                <button type="submit" className="button-component green food-primary" disabled={busy}>
                    {busy ? "Logging…" : plateCount ? `Log ${plateCount + 1} foods` : "Log it"}
                </button>
            </div>
        </form>
    );
}

interface QuickAddFormProps {
    busy: boolean;
    onAdd: (item: PlateItem) => void;
    onLog: (item: PlateItem) => void;
}

/** Calories and macros without a food; MacroFactor-style, the macros' calories are shown to check against. */
function QuickAddForm({ busy, onAdd, onLog }: QuickAddFormProps) {
    const [name, setName] = useState("");
    const [kcal, setKcal] = useState("");
    const [protein, setProtein] = useState("");
    const [carbs, setCarbs] = useState("");
    const [fat, setFat] = useState("");
    const [error, setError] = useState<string | null>(null);
    const macroNumbers = [protein, carbs, fat].map(v => parseAmount(v) ?? 0);
    const macroKcal = macroNumbers.some(Number.isNaN) ? null : Math.round(macroNumbers[0] * 4 + macroNumbers[1] * 4 + macroNumbers[2] * 9);

    function item(): PlateItem | null {
        const k = parseAmount(kcal);
        if (k === null || Number.isNaN(k)) { setError("Enter the calories."); return null; }
        if (macroNumbers.some(Number.isNaN)) { setError("Macros must be numbers, or left empty."); return null; }
        const nutrients = { kcal: k, proteinG: macroNumbers[0], carbsG: macroNumbers[1], fatG: macroNumbers[2], fibreG: null };
        setError(null);
        return plateItem({ name: name.trim() || null, nutrients }, {
            name: name.trim() || "Quick add", brand: null, foodId: null, grams: null,
            servingName: null, servingCount: null, nutrients, per100G: null,
        });
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        const it = item();
        if (it) onLog(it);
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
            <p className="tool-hint food-macro-sum">{macroKcal ? `The macros add up to ${formatKcal(macroKcal)} kcal.` : "Macros are optional."}</p>
            {error && <p className="food-error" role="alert">{error}</p>}
            <div className="food-actions">
                <button type="button" className="button-component modern food-primary" disabled={busy} onClick={() => { const it = item(); if (it) onAdd(it); }}>
                    Add to plate
                </button>
                <button type="submit" className="button-component green food-primary" disabled={busy}>{busy ? "Logging…" : "Log it"}</button>
            </div>
        </form>
    );
}

const MACRO_ROWS = [
    { key: "kcal", label: "Calories", cls: "kcal", unit: "kcal" },
    { key: "proteinG", label: "Protein", cls: "protein", unit: "g" },
    { key: "carbsG", label: "Carbs", cls: "carbs", unit: "g" },
    { key: "fatG", label: "Fat", cls: "fat", unit: "g" },
] as const;

/** What's on the plate, each removable, and how much of the day's targets the plate is. */
function PlateView({ plate, totals, targets, onRemove, onMore }: {
    plate: PlateItem[];
    totals: NutrientsData;
    targets: NutritionTargetsData | null;
    onRemove: (key: string) => void;
    onMore: () => void;
}) {
    return (
        <div className="food-plate">
            <ul className="food-plate-items">
                {plate.map(i => (
                    <li key={i.key} className="food-plate-item">
                        <span className="food-pick-text">
                            <span className="food-pick-name">{i.preview.name}</span>
                            <span className="food-muted food-pick-amount">{formatKcal(i.preview.nutrients.kcal)} kcal · {describeAmount(i.preview)}</span>
                        </span>
                        <button type="button" className="food-text-btn food-plate-remove" aria-label={`Take ${i.preview.name} off the plate`} onClick={() => onRemove(i.key)}>
                            <X size={15} aria-hidden />
                        </button>
                    </li>
                ))}
            </ul>
            <button type="button" className="food-text-btn food-new-btn" onClick={onMore}><Plus size={14} aria-hidden /> Add more</button>
            <h3 className="food-pick-heading">This plate{targets ? " of the day's targets" : ""}</h3>
            <ul className="food-plate-macros">
                {MACRO_ROWS.map(m => (
                    <li key={m.key} className={`food-plate-macro ${m.cls}`}>
                        <span className="food-plate-macro-head">
                            <span>{m.label}</span>
                            <span className="food-muted">{m.key === "kcal" ? formatKcal(totals[m.key]) : Math.round(totals[m.key])}{targets ? ` / ${formatKcal(targets[m.key])}` : ""} {m.unit}</span>
                        </span>
                        {targets && <span className="food-bar" aria-hidden><span style={{ width: `${fill(totals[m.key], targets[m.key]) * 100}%` }} /></span>}
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default AddFoodDialog;
