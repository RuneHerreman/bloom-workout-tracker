import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownWideNarrow, BookOpen, ListFilter, MessageSquareText, ChevronLeft, CookingPot, Pencil, Plus, Rocket, ScanBarcode, Search, UtensilsCrossed, X, Check, ChevronDown } from "lucide-react";
import ListCard, { ListCardItem } from "../../../components/ui/ListCard.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { DatabaseFoodBody, FoodData, FoodEntryData, LogFoodEntryBody, NutrientsData, NutritionTargetsData, ProductData, RecentFoodData, ParsedPartData, SavedMealData, ServingSizeData, SearchFoodsOutput, ParsedGenericData } from "../types.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import Button from "../../../components/ui/Button.tsx";
import Input from "../../../components/ui/Input.tsx";
import Field from "../../../components/ui/Field.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import { Calendar } from "../../../components/ui/DatePicker.tsx";
import { localToday } from "../../body/api.ts";
import {
    createFood, createSavedMeal, getFoodDay, getTargets, parseMealText, peekFoods, deleteFood, deleteSavedMeal, getFoods, getRecentFoods, getSavedMeals, saveDatabaseFood, searchFoods, updateFood,
} from "../api.ts";
import { canScanBarcodes, isBarcode } from "../barcode.ts";
import { logPlateItems, logSavedMeal } from "../outbox.ts";
import { addNutrients, describeAmount, fill, formatGrams, formatKcal, gramsFor, nutrientsFor, parseAmount, sumNutrients, type AmountUnit } from "../foodMath.ts";
import { atTime, hourLabel } from "../timeline.ts";
import RecipeForm from "./RecipeForm.tsx";
import DescribeMeal from "./DescribeMeal.tsx";
import Menu from "../../../components/ui/Menu.tsx";
import InlineArrow from "../../../components/ui/InlineArrow.tsx";
import AmountFields from "./AmountFields.tsx";
import BarcodeScanner from "./BarcodeScanner.tsx";
import FoodForm, { IconPicker } from "./FoodForm.tsx";
import { iconFor } from "../foodIcons.ts";
import { matchTier, rankFoods, searchWords, TYPO } from "../foodSearch.ts";
import NewPortionFields from "./NewPortionFields.tsx";
import NumberField from "./NumberField.tsx";
import { FoodIcon } from "./FoodIcon.tsx";
import { ScopeSwitch } from "./FoodFacts.tsx";
import NutrientBreakdown from "./NutrientBreakdown.tsx";
import { MealOffers, PlateExtras } from "./Recommendations.tsx";
import FoodDetail, { RoundAction } from "./FoodDetail.tsx";
import { FoodName, KcalMark, NUTRIENT_ROWS } from "./Macro.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Select from "../../../components/ui/Select.tsx";

interface AddFoodDialogProps {
    date: string;
    /** When it's eaten: the timeline hour picked, or now. Can be changed in the sheet. */
    at: Date;
    /** The day's targets and what's logged already, for the running total. */
    targets: NutritionTargetsData | null;
    dayTotals: NutrientsData;
    /** Open straight on the barcode scanner (the scan button next to the page's search). */
    scan?: boolean;
    onClose: () => void;
    /** After a save: `synced` when the server has it, `queued` when it waits on the device; what was logged. */
    onLogged: (status: "synced" | "queued", logged: Logged) => void;
}

/** What one Log put on the day: for the toast ("Logged oats · 223 kcal"), its Undo and the row to show. */
export interface Logged {
    clientIds: string[];
    /** yyyy-MM-dd: the day it went on (the sheet can log on another day than the page shows). */
    date?: string;
    names: string[];
    kcal: number;
}

type Step =
    | { kind: "pick" }
    | { kind: "new" }
    | { kind: "product"; product: ProductData }
    | { kind: "amount"; food: FoodData; last?: RecentFoodData }
    | { kind: "quick-edit"; item: PlateItem }
    | { kind: "edit"; food: FoodData }
    | { kind: "recipe"; food?: FoodData }
    | { kind: "plate" }
    | { kind: "meal" };

/** Something on the plate: what to send, and how it shows meanwhile. Logged together, at the sheet's time. */
export interface PlateItem {
    key: string;
    body: Omit<LogFoodEntryBody, "clientId" | "loggedAt">;
    preview: Omit<FoodEntryData, "id" | "clientId" | "loggedAt">;
    /** The food it's an amount of, to change that amount from the plate; quick adds have none. */
    food?: FoodData;
    /** A generic food from a description (#218): the others it could have been. It's saved to your foods on Log. */
    generic?: { said: string; matches: ParsedGenericData[]; index: number };
}

let plateKeys = 0;
const plateItem = (body: PlateItem["body"], preview: PlateItem["preview"], food?: FoodData): PlateItem => ({ key: `p${++plateKeys}`, body, preview, food });

/** An amount of a food as a plate item: grams, or a count of one of its servings. */
function foodItem(food: FoodData, quantity: number, unit: AmountUnit): PlateItem {
    const grams = gramsFor(quantity, unit);
    const serving = unit.kind === "serving" ? { servingName: unit.serving.name, servingCount: quantity } : { servingName: null, servingCount: null };
    return plateItem({ foodId: food.id, grams, ...serving },
        { name: food.name, brand: food.brand, foodId: food.id, grams, ...serving, nutrients: nutrientsFor(food.per100G, grams), per100G: food.per100G }, food);
}

/** A database food as it sits on the plate before it's saved: no id yet. */
function unsavedFood(p: ProductData): FoodData {
    const n = productBody(p).per100G;
    return { id: "", name: p.name, brand: p.brand, per100G: n, servings: p.servings, source: p.source, externalId: p.externalId, recipe: null, icon: null, barcodes: [] };
}

/** One of a description's generic matches on the plate, at the amount given. */
function genericItem(said: string, matches: ParsedGenericData[], index: number, amount: Omit<ParsedGenericData, "food">): PlateItem {
    const food = unsavedFood(matches[index].food);
    const serving = food.servings.find(s => s.name === amount.servingName);
    const item = serving && amount.servingCount ? foodItem(food, amount.servingCount, { kind: "serving", serving }) : foodItem(food, amount.grams, { kind: "grams" });
    return { ...item, generic: { said, matches, index } };
}

/** Another match for the same words, keeping the amount: the same count of its portion, else the same grams. */
function swapMatch(item: PlateItem, index: number): PlateItem {
    const { said, matches } = item.generic!;
    const next = matches[index];
    const count = item.preview.servingCount;
    const amount = count && next.servingName
        ? { grams: item.preview.grams!, servingName: next.servingName, servingCount: count }
        : { grams: item.preview.grams!, servingName: null, servingCount: null };
    return genericItem(said, matches, index, amount);
}

/** Saves the plate's generic foods to your foods (one saved before comes back), so they can be logged by id. */
async function saveGeneric(items: PlateItem[]): Promise<PlateItem[]> {
    return Promise.all(items.map(async item => {
        if (!item.generic) return item;
        const saved = await saveDatabaseFood(productBody(item.generic.matches[item.generic.index].food));
        return { ...item, body: { ...item.body, foodId: saved.id }, preview: { ...item.preview, foodId: saved.id }, food: saved, generic: undefined };
    }));
}

/** The unit a plate item's amount is in: its serving when the food still has it, otherwise grams. */
function unitOf(item: PlateItem): AmountUnit {
    const serving = item.preview.servingName ? item.food?.servings.find(s => s.name === item.preview.servingName) : undefined;
    return serving && item.preview.servingCount ? { kind: "serving", serving } : { kind: "grams" };
}

const timeValue = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** What the online search last answered for a query; `result` null = the food database couldn't be reached. */
type OnlineSearch = { query: string; result: SearchFoodsOutput | null };

/** How many recent foods the sheet lists; the rest only remember last time's amount. */
const RECENT_SHOWN = 10;
const SEARCH_DELAY_MS = 350;
const NUTRIENT_NAMES = { kcal: "calories", proteinG: "protein", carbsG: "carbs", fatG: "fat" } as const;

/** Whether every word typed is in the name or the brand, in any order; shown at once, before the server answers. */
const matches = (f: FoodData, q: string) => (isBarcode(q) ? f.externalId === q : matchTier(f, q) < TYPO);

/** A product's values as a request; only called for complete products or after the user filled in the gaps. */
function productBody(p: ProductData): DatabaseFoodBody {
    const n = p.per100G;
    return {
        externalId: p.externalId, source: p.source, name: p.name, brand: p.brand, servings: p.servings,
        per100G: { kcal: n.kcal ?? 0, proteinG: n.proteinG ?? 0, carbsG: n.carbsG ?? 0, fatG: n.fatG ?? 0, fibreG: n.fibreG, other: n.other ?? {} },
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

/** A row's calories, right-aligned like MacroFactor's: the number and the flame; a dash when the source has none. */
function Kcal({ value }: { value: number | null | undefined }) {
    return value == null
        ? <span className="food-pick-kcal"><span aria-hidden>–</span><span className="sr-only">no calories</span></span>
        : <span className="food-pick-kcal"><b>{formatKcal(value)}</b><KcalMark /></span>;
}

/**
 * Pick one of your foods, a product from Open Food Facts (search or barcode) or make one, say how much and put it on
 * the plate; or quick add. Log puts everything on the plate in the day at the sheet's time.
 */
function AddFoodDialog({ date: initialDate, at: initialAt, targets: pageTargets, dayTotals: pageTotals, scan, onClose, onLogged }: AddFoodDialogProps) {
    /** The day it goes on: the page's, or another one picked in the When popup. */
    const [date, setDate] = useState(initialDate);
    const [when, setWhen] = useState(false);
    const whenButton = useRef<HTMLButtonElement>(null);
    // Another day: its own targets and what's logged on it, for the running total.
    const [other, setOther] = useState<{ date: string; targets: NutritionTargetsData | null; totals: NutrientsData } | null>(null);
    useEffect(() => {
        if (date === initialDate) return;
        let live = true;
        Promise.all([getTargets(date).then(t => t.targets).catch(() => null), getFoodDay(date).then(d => d.totals).catch(() => sumNutrients([]))])
            .then(([t, totals]) => { if (live) setOther({ date, targets: t, totals }); });
        return () => { live = false; };
    }, [date, initialDate]);
    const elsewhere = date !== initialDate ? (other?.date === date ? other : null) : null;
    const targets = date === initialDate ? pageTargets : elsewhere?.targets ?? null;
    const dayTotals = date === initialDate ? pageTotals : elsewhere?.totals ?? sumNutrients([]);
    const scanning = useMemo(canScanBarcodes, []);
    // MacroFactor's order: Scan first (where there's a camera), then Search, Quick add, Library.
    const [tab, setTab] = useState<"scan" | "foods" | "quick" | "library">(scan && scanning ? "scan" : "foods");
    const [libKind, setLibKind] = useState<"recipes" | "foods" | "meals">("foods");
    const [libSort, setLibSort] = useState<LibrarySort>("created");
    const [libFilter, setLibFilter] = useState("");
    const [at, setAt] = useState(initialAt);
    const [plate, setPlate] = useState<PlateItem[]>([]);
    const [logging, setLogging] = useState(false);
    const [plateError, setPlateError] = useState<string | null>(null);
    const [step, setStep] = useState<Step>({ kind: "pick" });
    const [foods, setFoods] = useState<FoodData[] | null>(() => peekFoods() ?? null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const [online, setOnline] = useState<OnlineSearch | null>(null);
    /** A search that found nothing, handed to "Describe what you ate". */
    const [toDescribe, setToDescribe] = useState("");
    const [saving, setSaving] = useState<string | null>(null);
    const [pickError, setPickError] = useState<string | null>(null);
    const [savedMeals, setSavedMeals] = useState<SavedMealData[]>([]);
    /** The plate's "Save as meal": null when closed, else the name being typed. */
    const [mealName, setMealName] = useState<string | null>(null);
    const [mealIcon, setMealIcon] = useState<string | null>(null);
    const [pickingMealIcon, setPickingMealIcon] = useState(false);
    const [plateNote, setPlateNote] = useState<string | null>(null);
    /** The meal builder (Create meal): its foods, name and icon. While `forMeal`, foods picked go here, not on the plate. */
    const [forMeal, setForMeal] = useState(false);
    const [mealItems, setMealItems] = useState<PlateItem[]>([]);
    const [draftName, setDraftName] = useState("");
    const [draftIcon, setDraftIcon] = useState<string | null>(null);
    const [draftBusy, setDraftBusy] = useState(false);
    const [recent, setRecent] = useState<RecentFoodData[] | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
    const { recentFoodsFirst: recentFirst, describeMeal } = usePreferences().preferences.loggingAids;
    const [described, setDescribed] = useState<ParsedPartData[]>([]);

    useEffect(() => {
        getFoods().then(setFoods).catch(e => { setFoods([]); setLoadError((e as { error?: string })?.error ?? "Couldn't load your foods."); });
        getSavedMeals().then(setSavedMeals).catch(() => {});
    }, []);

    // What you usually eat around this hour. Listed unless "Recent foods first" is off; last time's amounts always help.
    const hour = at.getHours();
    useEffect(() => {
        let live = true;
        getRecentFoods(localToday(), atTime(date, hour))
            .then(foods => { if (live) setRecent(foods); })
            .catch(() => { if (live) setRecent([]); });
        return () => { live = false; };
    }, [date, hour]);

    const plateTotals = sumNutrients(plate.map(i => i.preview.nutrients));
    const withPlate = addNutrients(dayTotals, plateTotals);

    /**
     * Logs the plate (and `extra`, when given) at the sheet's time, optimistically and as one request: it shows on the
     * day at once, the server takes all of it or none, and a refusal takes it all off the day again (FoodPage).
     */
    async function logPlate(extra: PlateItem[] = []): Promise<Logged | null> {
        let items = [...plate, ...extra];
        if (items.length === 0) return { clientIds: [], names: [], kcal: 0 };
        if (logging) return null;
        // Only guards a double tap: saving on the device takes milliseconds, so there's no "Logging…" to show.
        setLogging(true);
        setPlateError(null);
        try {
            items = await saveGeneric(items);
            const clientIds = await logPlateItems(date, items, at.toISOString());
            setPlate([]);
            setLogging(false);
            return { clientIds, names: items.map(i => i.preview.name), kcal: items.reduce((sum, i) => sum + i.preview.nutrients.kcal, 0) };
        } catch (err) {
            // Saving a generic food or the device's own storage failed; the plate stays as it was.
            setPlateError((err as { error?: string })?.error ?? "Couldn't log the plate, try again.");
            setLogging(false);
            return null;
        }
    }

    async function logAll(extra: PlateItem[] = []) {
        const logged = await logPlate(extra);
        if (logged) onLogged("queued", { ...logged, date });
    }

    const addToPlate = (item: PlateItem) => {
        if (forMeal) {
            // A meal holds foods; a quick add has none.
            if (!item.food) { setPickError("A meal holds foods, not quick adds."); return; }
            setMealItems(list => [...list, item]);
            setStep({ kind: "meal" });
            setQuery("");
            return;
        }
        setPlate(list => [...list, item]); setStep({ kind: "pick" }); setQuery("");
    };
    function closeBuilder() { setForMeal(false); setMealItems([]); setDraftName(""); setDraftIcon(null); setPickingMealIcon(false); setPickError(null); setStep({ kind: "pick" }); }
    /** The builder's meal saved (Library → Meals), and logged at the sheet's time too when `logToo`. */
    async function saveDraft(logToo: boolean) {
        const name = draftName.trim();
        if (!name || mealItems.length === 0) return;
        setDraftBusy(true);
        setPickError(null);
        try {
            const meal = await createSavedMeal({ name, date, icon: draftIcon, foods: (await saveGeneric(mealItems)).map(i => ({ foodId: i.body.foodId!, grams: i.body.grams ?? 0 })) });
            setSavedMeals(list => [...list, meal]);
            closeBuilder();
            if (logToo) await logMeal(meal);
            else { setTab("library"); setLibKind("meals"); }
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? "Couldn't save the meal, try again.");
        } finally { setDraftBusy(false); }
    }
    /** A plate item changed from the plate keeps its place. */
    const updateOnPlate = (key: string, item: PlateItem) => setPlate(list => list.map(i => (i.key === key ? { ...item, key } : i)));

    const q = query.trim().toLowerCase();

    /** A suggestion or usual meal: its foods on the plate, shown so they can be changed before logging. */
    function addMeal(items: { food: FoodData; grams: number }[]) {
        setPlate(list => [...list, ...items.map(i => foodItem(i.food, i.grams, { kind: "grams" }))]);
        setFoods(list => [...(list ?? []), ...items.map(i => i.food).filter(f => !list?.some(l => l.id === f.id))]);
        setStep({ kind: "plate" });
    }

    /** A typed description (#135): what matched goes on the plate, still to be checked and logged. */
    async function describe(text: string) {
        const parts = await parseMealText({ text, today: localToday(), at: at.toISOString() });
        const items = parts.flatMap(p => (p.generic.length ? [genericItem(p.name, p.generic, 0, p.generic[0])] : p.items.flatMap(({ food, name, grams, servingName, servingCount, nutrients }) => {
            if (food && grams != null) {
                const serving = food.servings.find(s => s.name === servingName);
                return [serving && servingCount ? foodItem(food, servingCount, { kind: "serving", serving }) : foodItem(food, grams, { kind: "grams" })];
            }
            return nutrients
                ? [plateItem({ name, nutrients }, { name, brand: null, foodId: null, grams: null, servingName: null, servingCount: null, nutrients, per100G: null })]
                : [];
        })));
        setPlate(list => [...list, ...items]);
        setDescribed(parts);
        setToDescribe("");
    }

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
    // While the next answer is on its way the last one stays, so the list doesn't blink empty between keystrokes.
    const answer = q.length >= 2 ? (current ?? online)?.result : null;
    const products = answer?.products ?? [];

    // Your foods: best match first, then the ones you usually eat at this hour.
    const own = useMemo(() => {
        const local = (foods ?? []).filter(f => !q || matches(f, q));
        const fromServer = (answer?.foods ?? []).filter(f => !local.some(l => l.id === f.id));
        const all = [...local, ...fromServer];
        return isBarcode(q) ? all : rankFoods(all, q, recent ?? []);
    }, [foods, q, answer, recent]);
    // Yours come first, unless they're only guesses at a typo you never logged and a database has what was typed.
    const ownFirst = !q || isBarcode(q) || own.some(f => matchTier(f, q) < TYPO || recent?.some(r => r.food.id === f.id));

    const recents = recentFirst && !q ? (recent ?? []).slice(0, RECENT_SHOWN) : [];
    /** How much of a food you had last time, so picking it from the search or the library starts there too. */
    const lastAmount = (food: FoodData) => recent?.find(r => r.food.id === food.id);
    const meals = savedMeals.filter(m => !q || searchWords(q).every(w => searchWords(m.name).join(" ").includes(w)));
    const lf = libFilter.trim().toLowerCase();
    // Library: what you made yourself (your own foods, your recipes), not every food you once logged from a database.
    const libFoods = sortLibrary((foods ?? []).filter(f => (libKind === "recipes" ? !!f.recipe : f.source === "Manual" && !f.recipe) && (!lf || matches(f, lf))), libSort);
    const libMeals = savedMeals.filter(m => !lf || m.name.toLowerCase().includes(lf));

    // The saved meals and your own foods: in the Library tab all of them, in Search the ones that match.
    function mealSection(list: SavedMealData[]) {
        return (
                                <section aria-label="Saved meals">
                                    <h3 className="food-pick-heading">Saved meals</h3>
                                    <ListCard flat>
                                        {list.map(m => (
                                            <ListCardItem key={m.id} leading={<span className="food-pick-icon"><FoodIcon name={m.name} icon={m.icon} /></span>} trailing={<Kcal value={m.totals.kcal} />}
                                                onClick={saving === m.id ? undefined : () => logMeal(m)}
                                                actions={
                                                    <button type="button" className={`food-text-btn food-saved-delete${confirmDelete === m.id ? " is-confirming" : ""}`}
                                                        onClick={() => removeMeal(m)} onBlur={() => setConfirmDelete(c => (c === m.id ? null : c))}
                                                        aria-label={confirmDelete === m.id ? `Delete ${m.name}? Tap again` : `Delete ${m.name}`}>
                                                        {confirmDelete === m.id ? "Delete?" : <X size={14} aria-hidden />}
                                                    </button>
                                                }>
                                                <span className="food-pick-text">
                                                    <span className="food-pick-name">{m.name}</span>
                                                    <span className="food-muted food-pick-amount">
                                                        {saving === m.id ? "Logging…" : `${m.items.length} ${m.items.length === 1 ? "food" : "foods"}`}
                                                    </span>
                                                </span>
                                            </ListCardItem>
                                        ))}
                                    </ListCard>
                                </section>
                            );
    }
    function foodSection(list: FoodData[], heading: boolean) {
        return (
                                <section aria-label="Your foods">
                                    {heading && <h3 className="food-pick-heading">Your foods</h3>}
                                    <ListCard flat>
                                        {list.map(f => (
                                            <ListCardItem key={f.id} leading={<span className="food-pick-icon"><FoodIcon name={f.name} icon={f.icon} /></span>} trailing={<Kcal value={f.servings[0] ? nutrientsFor(f.per100G, f.servings[0].grams).kcal : f.per100G.kcal} />} onClick={() => setStep({ kind: "amount", food: f, last: lastAmount(f) })}>
<span className="food-pick-text">
                                                        <span className="food-pick-name"><FoodName name={f.name} brand={f.brand} /></span>
                                                        <span className="food-muted food-pick-amount">
                                                            {/* MacroFactor: the food's own portion and what it holds, else 100 g. */}
                                                            {f.servings[0] ? `1 ${f.servings[0].name} (${one(f.servings[0].grams)} g)` : "100 g"}
                                                        </span>
                                                    </span>
</ListCardItem>
                                        ))}
                                    </ListCard>
                                </section>
                            );
    }

    /** The plate as a saved meal (Library → Meals); the plate stays, to log it now too. */
    async function saveMeal() {
        const name = mealName?.trim();
        if (!name) return;
        setPlateError(null);
        try {
            const meal = await createSavedMeal({ name, date, icon: mealIcon, foods: (await saveGeneric(plate)).map(i => ({ foodId: i.body.foodId!, grams: i.body.grams ?? 0 })) });
            setSavedMeals(list => [...list, meal]);
            setMealName(null);
            setMealIcon(null);
            // Saved, not eaten: the plate empties and you land on the meal in Library → Meals, to log it now or later.
            setPlate([]);
            setStep({ kind: "pick" });
            setTab("library");
            setLibKind("meals");
            setPlateNote(null);
        } catch (err) {
            setPlateError((err as { error?: string })?.error ?? "Couldn't save the meal, try again.");
        }
    }

    /** A saved meal (and what's on the plate) logged at once: shown on the day straight away, the sheet closes. */
    async function logMeal(saved: SavedMealData) {
        setPickError(null);
        try {
            const plate = await logPlate();
            if (!plate) return;
            const meal = await logSavedMeal(date, saved.id, saved.items, at.toISOString());
            onLogged("queued", {
                date,
                clientIds: [...plate.clientIds, ...meal],
                names: [...plate.names, saved.name],
                kcal: plate.kcal + saved.items.reduce((sum, i) => sum + i.nutrients.kcal, 0),
            });
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? "Couldn't log that meal, try again.");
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
            setStep({ kind: "amount", food, last: lastAmount(food) });
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? "Couldn't save that food, try again.");
        } finally {
            setSaving(null);
        }
    }

    /** Adds a portion to one of your foods, from the amount step. */
    async function addPortion(food: FoodData, portion: ServingSizeData): Promise<ServingSizeData> {
        const saved = await updateFood(food.id, {
            name: food.name, brand: food.brand, per100G: food.per100G, servings: [...food.servings, portion], icon: food.icon,
        });
        setFoods(list => (list ?? []).map(f => (f.id === saved.id ? saved : f)));
        setRecent(list => list?.map(r => (r.food.id === saved.id ? { ...r, food: saved } : r)) ?? null);
        setStep(s => (s.kind === "amount" && s.food.id === saved.id ? { ...s, food: saved } : s));
        return saved.servings.find(s => s.name === portion.name) ?? portion;
    }

    const title =
        step.kind === "new" ? "New food"
        : step.kind === "recipe" ? (step.food ? `Edit ${step.food.name}` : "New recipe")
        : step.kind === "product" ? step.product.name
        : step.kind === "edit" ? `Edit ${step.food.name}`
        : step.kind === "amount" ? step.food.name
        : step.kind === "plate" ? "Your plate"
        : step.kind === "meal" ? "New meal"
        : step.kind === "quick-edit" ? "Quick add"
        : "Add food";
    const typedBarcode = isBarcode(q);
    const nothingFound = !!q && own.length === 0 && products.length === 0 && meals.length === 0 && !searching;
    const back = step.kind === "meal" ? closeBuilder
        : step.kind === "quick-edit" ? () => setStep({ kind: "plate" })
        : step.kind === "amount" || step.kind === "plate" ? () => setStep({ kind: "pick" }) : undefined;
    const plateSum = { count: plate.length, kcal: plateTotals.kcal };

    return (
        <Overlay title={title} onClose={onClose} panelClassName="food-dialog food-sheet">
            {/* One bar, MacroFactor's: (close) · time · the day with this plate · the plate. */}
            <div className="food-sheet-bar">
                {/* A pill showing the time and day; tapping it opens When: the kit calendar and the time (a bottom sheet on phones). */}
                <span className="food-sheet-time">
                    <button ref={whenButton} type="button" className="food-sheet-time-btn" aria-haspopup="dialog" aria-expanded={when}
                        onClick={() => setWhen(o => !o)}>
                        <b>{timeValue(at)}</b>
                        <span className="food-sheet-day">{new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                        <span className="sr-only">, change the day or time</span>
                    </button>
                </span>
                {when && (
                    <Sheet title="When" anchor={whenButton} width={17.5} onClose={() => { setWhen(false); whenButton.current?.focus(); }}>
                        <div className="food-when">
                            <Field label="Time">
                                <Input type="time" value={timeValue(at)} required onChange={e => {
                                    const [h, m] = e.target.value.split(":").map(Number);
                                    if (Number.isFinite(h) && Number.isFinite(m)) setAt(atTime(date, h, m));
                                }} />
                            </Field>
                            <Calendar value={date} onPick={d => { setDate(d); setAt(atTime(d, at.getHours(), at.getMinutes())); }} />
                            <div className="food-when-foot">
                                <Button variant="primary" onClick={() => { setWhen(false); whenButton.current?.focus(); }}>Done</Button>
                            </div>
                        </div>
                    </Sheet>
                )}
                <span className="food-sheet-kcal">
                    {/* The same pill with or without a target: without one the ring is an empty track. */}
                    <KcalRing share={targets ? fill(withPlate.kcal, targets.kcal) : 0} />
                    <span aria-hidden><b>{formatKcal(withPlate.kcal)}</b>{targets ? ` / ${formatKcal(targets.kcal)}` : ""}</span>
                    <span className="sr-only">{`The day with this plate: ${formatKcal(withPlate.kcal)}${targets ? ` of ${formatKcal(targets.kcal)}` : ""} kcal`}</span>
                </span>
                <button type="button" className={`food-sheet-plate${plate.length ? " has-food" : ""}`} disabled={plate.length === 0}
                    aria-pressed={step.kind === "plate"} onClick={() => setStep(s => (s.kind === "plate" ? { kind: "pick" } : { kind: "plate" }))}>
                    <UtensilsCrossed size={15} aria-hidden /> <span className="food-sheet-plate-word">Plate</span> <span className="food-sheet-count">{plate.length}</span>
                </button>
            </div>

            {/* A food has its own title row (FoodDetail). */}
            {step.kind !== "pick" && step.kind !== "amount" && (
                <div className={`food-step-title${step.kind === "plate" ? " is-plate" : ""}`}>
                    {back && (
                        <button type="button" className="food-icon-btn food-step-back" aria-label="Back" onClick={back}>
                            <ChevronLeft size={20} aria-hidden />
                        </button>
                    )}
                    <p className="food-step-name">
                        {step.kind === "product" ? <FoodName name={step.product.name} brand={step.product.brand} />
                            : title}
                    </p>
                </div>
            )}

            {step.kind === "pick" && (
                <div className="food-tabs food-tabs-row">
                    <div className="food-tabs-list" role="tablist" aria-label="How to add">
                        {scanning && (
                            <button type="button" role="tab" aria-selected={tab === "scan"} className="food-tab" onClick={() => setTab("scan")}>
                                <ScanBarcode size={16} aria-hidden /> Scan
                            </button>
                        )}
                        <button type="button" role="tab" aria-selected={tab === "foods"} className="food-tab" onClick={() => setTab("foods")}>
                            <Search size={16} aria-hidden /> Search
                        </button>
                        <button type="button" role="tab" aria-selected={tab === "quick"} className="food-tab" onClick={() => setTab("quick")}>
                            <Rocket size={16} aria-hidden /> Quick add
                        </button>
                        <button type="button" role="tab" aria-selected={tab === "library"} className="food-tab" onClick={() => setTab("library")}>
                            <BookOpen size={16} aria-hidden /> Library
                        </button>
                    </div>
                    {/* Not a tab: it opens the meal builder (or goes back to it while foods are being picked for it). */}
                    <button type="button" className="food-tab food-tab-action"
                        onClick={() => { if (forMeal) { setStep({ kind: "meal" }); } else { setForMeal(true); setStep({ kind: "meal" }); } }}>
                        <CookingPot size={16} aria-hidden /> <span className="food-tab-action-text">{forMeal ? "Back to meal" : "Create meal"}</span>
                    </button>
                </div>
            )}

            {step.kind === "pick" && tab === "foods" && (
                <div className="food-pick">
                    {loadError && <p className="food-error" role="alert">{loadError}</p>}
                    {pickError && <p className="food-error" role="alert">{pickError}</p>}
                    {describeMeal && !q && <DescribeMeal parts={described} onParse={describe} onSearch={setQuery} initial={toDescribe} />}

                    {foods === null ? (
                        <p className="tool-hint">Loading your foods…</p>
                    ) : (
                        <div className="food-pick-results">
                            {!q && <MealOffers date={date} at={at} onPick={addMeal} />}

                            {recents.length > 0 && (
                                <section aria-labelledby="food-picks-heading">
                                    <h3 id="food-picks-heading" className="food-pick-heading">
                                        {recents.some(r => r.timesAround > 0) ? `Picks for ${hourLabel(hour)}` : "Recent"}
                                    </h3>
                                    <ListCard flat>
                                        {recents.map(r => (
                                            <ListCardItem key={r.food.id} leading={<span className="food-pick-icon"><FoodIcon name={r.food.name} icon={r.food.icon} /></span>} trailing={<Kcal value={nutrientsFor(r.food.per100G, r.grams).kcal} />} onClick={() => setStep({ kind: "amount", food: r.food, last: r })}>
<span className="food-pick-text">
                                                        <span className="food-pick-name"><FoodName name={r.food.name} brand={r.food.brand} /></span>
                                                        <span className="food-muted food-pick-amount">{describeAmount({ ...r, foodId: r.food.id })}</span>
                                                    </span>
</ListCardItem>
                                        ))}
                                    </ListCard>
                                </section>
                            )}

                            {q && meals.length > 0 && mealSection(meals)}
                            {q && ownFirst && own.length > 0 && foodSection(own, products.length > 0 || meals.length > 0)}

                            {bySource(products).map(group => (
                                <section key={group.source} aria-label={group.source === "Generic" ? "Common" : "Open Food Facts"}>
                                    <h3 className="food-pick-heading">{group.source === "Generic" ? "Common" : "Open Food Facts"}</h3>
                                    <ListCard flat>
                                        {/* Products without calories after the complete ones, so the kcal column reads down. */}
                                        {[...group.items].sort((a, b) => Number(a.per100G.kcal == null) - Number(b.per100G.kcal == null)).map(p => (
                                            <ListCardItem key={p.externalId} leading={<span className="food-pick-icon"><FoodIcon name={p.name} /></span>} trailing={<Kcal value={p.per100G.kcal} />} onClick={() => pickProduct(p)}>
<span className="food-pick-text">
                                                        <span className="food-pick-name"><FoodName name={p.name} brand={p.brand} /></span>
                                                        <span className="food-muted food-pick-amount">
                                                            {saving === p.externalId ? "Saving…" : p.per100G.kcal != null ? "Per 100 g" : "values missing"}
                                                        </span>
                                                    </span>
</ListCardItem>
                                        ))}
                                    </ListCard>
                                </section>
                            ))}

                            {q && !ownFirst && own.length > 0 && foodSection(own, true)}

                            {!q && own.length === 0 && meals.length === 0 && foods.length === 0 && (
                                <p className="tool-hint food-pick-empty">You have no foods yet. Search Open Food Facts, or add one with its label values.</p>
                            )}
                            {nothingFound && (
                                <div className="food-no-match">
                                    <p className="tool-hint">
                                        {typedBarcode && current && !unavailable ? `No product with barcode ${q}. Add it with its label values.`
                                            : `No food matches “${query.trim()}”.`}
                                    </p>
                                    <div className="food-no-match-actions">
                                        <Button variant="secondary" icon={<Plus size={16} aria-hidden />} onClick={() => setStep({ kind: "new" })}>Add as a new food</Button>
                                        {describeMeal && !forMeal && !typedBarcode && (
                                            <Button variant="ghost" icon={<MessageSquareText size={16} aria-hidden />}
                                                onClick={() => { setToDescribe(query.trim()); setQuery(""); setOnline(null); }}>
                                                Describe it
                                            </Button>
                                        )}
                                    </div>
                                </div>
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
                        {!nothingFound && (
                            <button type="button" className="food-text-btn food-new-btn" onClick={() => setStep({ kind: "new" })}>
                                <Plus size={14} aria-hidden /> New food{q && !typedBarcode && foods?.every(f => f.name.toLowerCase() !== q) ? ` “${query.trim()}”` : ""}
                            </button>
                        )}
                        <button type="button" className="food-text-btn food-new-btn" onClick={() => setStep({ kind: "recipe" })}>
                            <CookingPot size={14} aria-hidden /> New recipe
                        </button>
                    </div>
                    {/* MacroFactor: the search field at the bottom, by the thumb, with Log next to it once the plate has food. */}
                    <div className="food-pick-dock">
                        {plateError && <p className="food-error" role="alert">{plateError}</p>}
                        <div className="food-pick-dock-row">
                        <div className="food-search">
                            <Search size={17} aria-hidden />
                            <label className="sr-only" htmlFor="food-search-input">Search foods or type a barcode</label>
                            <input id="food-search-input" type="search" value={query} placeholder="Search for a food" autoFocus
                                onChange={e => {
                                    setQuery(e.target.value);
                                    setPickError(null);
                                    // A new search shouldn't open with the last one's results.
                                    if (e.target.value.trim().length < 2) setOnline(null);
                                }} />
                            {scanning && (
                                <button type="button" className="food-scan-btn" aria-label="Scan" title="Scan a barcode" onClick={() => setTab("scan")}>
                                    <ScanBarcode size={19} aria-hidden />
                                </button>
                            )}
                        </div>
                            {plate.length > 0 && (
                                <button type="button" className="button-component green food-primary food-dock-log" disabled={logging} onClick={() => logAll()}>
                                    {`Log ${plate.length} ${plate.length === 1 ? "food" : "foods"}`}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {step.kind === "pick" && tab === "library" && (
                <div className="food-pick">
                    {/* MacroFactor's library: recipes, foods or saved meals; sorted as you like; filtered from the bottom. */}
                    <div className="food-library-bar">
                        <Segmented label="Show" fill className="food-library-kinds" value={libKind} onChange={setLibKind}
                            options={[{ value: "recipes", label: "Recipes" }, { value: "foods", label: "Foods" }, { value: "meals", label: "Meals" }]} />
                        <button type="button" className="food-round-add" aria-label={libKind === "recipes" ? "New recipe" : libKind === "meals" ? "New meal" : "New food"}
                            title={libKind === "recipes" ? "New recipe" : libKind === "meals" ? "New meal" : "New food"}
                            onClick={() => (libKind === "meals" ? (setForMeal(true), setStep({ kind: "meal" })) : setStep(libKind === "recipes" ? { kind: "recipe" } : { kind: "new" }))}>
                            <Plus size={20} aria-hidden />
                        </button>
                    </div>
                    {libKind !== "meals" && (
                        <div className="food-library-head">
                            <h3 className="food-pick-heading">{libKind === "recipes" ? "Recipes" : "Foods"}</h3>
                            <span className="food-library-sort">
                                <ArrowDownWideNarrow size={16} aria-hidden />
                                <Select bare aria-label="Sort by" value={libSort} onChange={v => setLibSort(v as LibrarySort)}
                                    options={[{ value: "created", label: "Created" }, { value: "modified", label: "Modified" }, { value: "az", label: "A–Z" }, { value: "za", label: "Z–A" }]} />
                            </span>
                        </div>
                    )}
                    {foods === null ? <p className="tool-hint">Loading your foods…</p> : (
                        <div className="food-pick-results">
                            {libKind === "meals"
                                ? (libMeals.length > 0 ? mealSection(libMeals) : <p className="tool-hint food-pick-empty">{libFilter ? "No saved meal matches." : "Put foods on the plate and tap Save as meal, or save foods from the log."}</p>)
                                : libFoods.length > 0 ? foodSection(libFoods, false)
                                : <p className="tool-hint food-pick-empty">{libFilter ? `No ${libKind === "recipes" ? "recipe" : "food"} matches “${libFilter.trim()}”.` : libKind === "recipes" ? "Your recipes show here." : "Foods you add or save show here."}</p>}
                        </div>
                    )}
                    <div className="food-pick-dock">
                        <div className="food-pick-dock-row">
                            <div className="food-search">
                                <ListFilter size={17} aria-hidden />
                                <label className="sr-only" htmlFor="food-library-filter">Filter the library</label>
                                <input id="food-library-filter" type="search" value={libFilter} placeholder={`Filter ${libKind}`}
                                    onChange={e => setLibFilter(e.target.value)} />
                            </div>
                            {plate.length > 0 && (
                                <button type="button" className="button-component green food-primary food-dock-log" disabled={logging} onClick={() => logAll()}>
                                    {`Log ${plate.length} ${plate.length === 1 ? "food" : "foods"}`}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {step.kind === "pick" && tab === "quick" && (
                // Keyed on the plate so the form starts empty again once its food is on the plate.
                <QuickAddForm key={plate.length} plate={plateSum} error={plateError} busy={logging}
                    onAdd={addToPlate} onLog={item => logAll(item ? [item] : [])} />
            )}

            {step.kind === "meal" && pickingMealIcon && (
                <IconPicker current={draftIcon ?? iconFor(draftName)} onCancel={() => setPickingMealIcon(false)}
                    onPick={i => { setDraftIcon(i); setPickingMealIcon(false); }} />
            )}

            {step.kind === "meal" && !pickingMealIcon && (
                <div className="food-plate">
                    <form id="food-meal-form" className="food-save-meal" onSubmit={e => { e.preventDefault(); void saveDraft(false); }}>
                        <button type="button" className="food-meal-icon" aria-label="Choose icon" onClick={() => setPickingMealIcon(true)}>
                            <FoodIcon name={draftName || "meal"} icon={draftIcon} size={22} />
                        </button>
                        <label className="sr-only" htmlFor="food-meal-name">Meal name</label>
                        <Input id="food-meal-name" type="text" value={draftName} maxLength={60} autoFocus
                            placeholder="Meal name, e.g. Chicken rice bowl" onChange={e => setDraftName(e.target.value)} />
                    </form>
                    {mealItems.length > 0 && (
                        <ul className="food-plate-items">
                            {mealItems.map(i => (
                                <PlateRow key={i.key} item={i} onEditQuick={() => {}}
                                    onChange={item => setMealItems(list => list.map(x => (x.key === i.key ? { ...item, key: i.key } : x)))}
                                    onRemove={() => setMealItems(list => list.filter(x => x.key !== i.key))} />
                            ))}
                        </ul>
                    )}
                    <div className="food-foot-actions food-meal-add">
                        <Button variant="ghost" icon={<Plus size={16} aria-hidden />} onClick={() => { setPickError(null); setStep({ kind: "pick" }); setTab("foods"); }}>
                            Add food
                        </Button>
                    </div>
                </div>
            )}

            {step.kind === "meal" && !pickingMealIcon && (
                <div className="food-sheet-foot">
                    {pickError && <p className="food-error" role="alert">{pickError}</p>}
                    <div className="food-foot-actions">
                        <Button variant="ghost" disabled={draftBusy || !draftName.trim() || mealItems.length === 0} onClick={() => void saveDraft(true)}>Save and log</Button>
                        <button type="submit" form="food-meal-form" className="button-component green food-primary food-foot-wide"
                            disabled={draftBusy || !draftName.trim() || mealItems.length === 0}>
                            {mealItems.length === 0 ? "Save meal" : `Save meal · ${formatKcal(sumNutrients(mealItems.map(i => i.preview.nutrients)).kcal)} kcal`}
                        </button>
                    </div>
                </div>
            )}

            {step.kind === "plate" && pickingMealIcon && (
                <IconPicker current={mealIcon ?? iconFor(mealName ?? "")} onCancel={() => setPickingMealIcon(false)}
                    onPick={i => { setMealIcon(i); setPickingMealIcon(false); }} />
            )}

            {step.kind === "plate" && !pickingMealIcon && (
                <PlateView plate={plate} totals={plateTotals} day={dayTotals} targets={targets} date={date} at={at}
                    onAdd={(food, grams) => setPlate(list => [...list, foodItem(food, grams, { kind: "grams" })])}
                    onChange={updateOnPlate} onEditQuick={item => setStep({ kind: "quick-edit", item })}
                    onRemove={key => setPlate(list => { const next = list.filter(i => i.key !== key); if (!next.length) setStep({ kind: "pick" }); return next; })} />
            )}

            {/* The foods tab and the plate log what's on the plate; the forms carry their own bottom bar. One bar at a time. */}
            {step.kind === "plate" && !pickingMealIcon && plate.length > 0 && (
                <div className="food-sheet-foot">
                    {plateError && <p className="food-error" role="alert">{plateError}</p>}
                    <p className="food-muted food-plate-note" role="status">{plateNote}</p>
                    {mealName !== null ? (
                        // Save the plate as a meal: its name, then Save; the plate stays to log too.
                        <form className="food-save-meal" onSubmit={e => { e.preventDefault(); void saveMeal(); }}>
                            <button type="button" className="food-meal-icon" aria-label="Choose icon" onClick={() => setPickingMealIcon(true)}>
                                <FoodIcon name={mealName || "meal"} icon={mealIcon} size={22} />
                            </button>
                            <label className="sr-only" htmlFor="food-meal-name">Meal name</label>
                            <Input id="food-meal-name" type="text" value={mealName} maxLength={60} autoFocus
                                placeholder="e.g. Chicken rice bowl" onChange={e => setMealName(e.target.value)} />
                            <Button variant="ghost" onClick={() => setMealName(null)}>Cancel</Button>
                            <Button variant="primary" type="submit" disabled={!mealName.trim()}>Save</Button>
                        </form>
                    ) : (
                        <div className="food-foot-actions">
                            {/* A meal holds your foods; a quick add has none, so then there's nothing to save. */}
                            {plate.every(i => i.food) && (
                                <Button variant="ghost" onClick={() => { setPlateNote(null); setMealName(""); }}>Save as meal</Button>
                            )}
                            <button type="button" className="button-component green food-primary food-foot-wide" disabled={logging} onClick={() => logAll()}>
                                {logLabel(plate.length, plateTotals.kcal)}
                            </button>
                        </div>
                    )}
                </div>
            )}

            {step.kind === "pick" && tab === "scan" && (
                <BarcodeScanner
                    onCancel={() => setTab("foods")}
                    onDetected={code => { setQuery(code); setTab("foods"); }}
                />
            )}

            {step.kind === "new" && (
                <FoodForm
                    initialName={typedBarcode ? "" : query.trim()}
                    initialBarcode={typedBarcode ? q : undefined}
                    onCancel={() => setStep({ kind: "pick" })}
                    onSave={async body => {
                        // A barcode no database knows becomes your own food with that barcode: the next scan finds it.
                        const food = await createFood(body);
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
                <AmountForm key={step.food.id} food={step.food} last={step.last} busy={logging} forMeal={forMeal}
                    plate={plateSum} error={plateError} targets={targets} date={date} day={withPlate} onBack={() => setStep({ kind: "pick" })}
                    onAdd={addToPlate} onLog={item => (forMeal ? addToPlate(item) : logAll([item]))}
                    onAddPortion={step.food.recipe ? undefined : portion => addPortion(step.food, portion)}
                    onEdit={() => setStep(step.food.recipe ? { kind: "recipe", food: step.food } : { kind: "edit", food: step.food })} />
            )}

            {step.kind === "quick-edit" && (
                <QuickAddForm key={step.item.key} initial={step.item} plate={plateSum} error={null} busy={logging}
                    onAdd={item => { updateOnPlate(step.item.key, item); setStep({ kind: "plate" }); }} onLog={() => {}} />
            )}
        </Overlay>
    );
}

/** "Log 2 foods · 594 kcal": what the log button will do, counted with the food in the form when it's filled in. */
function logLabel(count: number, kcal: number): string {
    return count === 0 ? "Log food" : `Log ${count} ${count === 1 ? "food" : "foods"} · ${formatKcal(kcal)} kcal`;
}

const RING = 2 * Math.PI * 8;

/** The day's calories against the target as a small ring, in the bar's kcal pill. */
function KcalRing({ share }: { share: number }) {
    return (
        <svg className="food-kcal-ring" viewBox="0 0 20 20" aria-hidden>
            <circle className="food-kcal-ring-track" cx="10" cy="10" r="8" />
            {share > 0 && <circle className="food-kcal-ring-fill" cx="10" cy="10" r="8" strokeDasharray={`${RING * share} ${RING}`} transform="rotate(-90 10 10)" />}
        </svg>
    );
}

/** How many items are on the plate and their calories. */
interface PlateSum { count: number; kcal: number }

interface AmountFormProps {
    food: FoodData;
    /** Last time's amount, to start from. */
    last?: RecentFoodData;
    /** Something on the plate is being logged. */
    busy: boolean;
    plate: PlateSum;
    /** Why logging the plate failed. */
    error: string | null;
    /** The day so far with the plate: where it ends up with this food too. */
    day: NutrientsData;
    targets: NutritionTargetsData | null;
    onAdd: (item: PlateItem) => void;
    /** Log this with whatever is on the plate. */
    onLog: (item: PlateItem) => void;
    /** Adds a portion to the food and returns it as saved; a recipe's portions come from its ingredients. */
    onAddPortion?: (portion: ServingSizeData) => Promise<ServingSizeData>;
    /** Open the food (or recipe) itself to change its values. */
    onEdit: () => void;
    onBack: () => void;
    /** The day the food goes on (yyyy-MM-dd). */
    date: string;
    /** Picking for the meal builder: one action, "Add to meal", instead of plate and log. */
    forMeal?: boolean;
}

/** A food: its numbers for the amount picked, what that does to the day, and a bottom bar with the amount and the two actions. */
function AmountForm({ food, last, busy, plate, error: plateError, day, targets, date, onAdd, onLog, onAddPortion, onEdit, onBack, forMeal }: AmountFormProps) {
    const first = food.servings[0];
    const lastServing = last?.servingName ? food.servings.find(s => s.name === last.servingName) : undefined;
    const [unit, setUnit] = useState<AmountUnit>(
        lastServing ? { kind: "serving", serving: lastServing } : last ? { kind: "grams" } : first ? { kind: "serving", serving: first } : { kind: "grams" });
    const [quantity, setQuantity] = useState(
        lastServing && last?.servingCount ? String(last.servingCount) : last ? String(last.grams) : first ? "1" : "100");
    const [tried, setTried] = useState(false);
    const [addingPortion, setAddingPortion] = useState(false);

    async function addPortion(portion: ServingSizeData) {
        const serving = await onAddPortion!(portion);
        setUnit({ kind: "serving", serving });
        setQuantity("1");
        setAddingPortion(false);
    }

    const q = parseAmount(quantity);
    const grams = q !== null && !Number.isNaN(q) && q > 0 ? gramsFor(q, unit) : null;
    const preview = grams !== null ? nutrientsFor(food.per100G, grams) : null;
    const amountError = grams === null || grams > 10_000 ? "Enter how much you had." : null;
    const shown = preview ?? nutrientsFor(food.per100G, 0);

    function item(): PlateItem | null {
        if (amountError || grams === null || q === null) { setTried(true); return null; }
        return foodItem(food, q, unit);
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        const it = item();
        if (it) onLog(it);
    }

    const count = plate.count + (amountError ? 0 : 1);
    return (
        <FoodDetail name={food.name} brand={food.brand} onBack={onBack} n={shown} day={day} targets={targets} date={date} onSubmit={submit}
            breakdownId="food-detail-nutrients"
            actions={<RoundAction icon={<Pencil size={18} />} label={food.recipe ? "Edit recipe" : "Edit food"} onClick={onEdit} />}
            foot={addingPortion && onAddPortion ? (
                <NewPortionFields existing={food.servings} onSave={addPortion} onCancel={() => setAddingPortion(false)} />
            ) : <>
                {plateError && <p className="food-error" role="alert">{plateError}</p>}
                <AmountFields quantity={quantity} onQuantity={setQuantity} unit={unit} error={tried ? amountError : null} onUnit={u => {
                    setUnit(u);
                    setQuantity(u.kind === "grams" ? String(grams ?? 100) : "1");
                }} servings={food.servings} onNewPortion={onAddPortion && (() => setAddingPortion(true))} />
                <div className="food-foot-buttons">
                    {forMeal ? (
                        <button type="submit" className="button-component green food-primary" disabled={busy}>Add to meal</button>
                    ) : <>
                        <button type="button" className="button-component modern food-primary" disabled={busy} onClick={() => { const it = item(); if (it) onAdd(it); }}>
                            Add to plate
                        </button>
                        <button type="submit" className="button-component green food-primary" disabled={busy}>
                            {busy ? "Logging…" : logLabel(count, plate.kcal + (amountError ? 0 : shown.kcal))}
                        </button>
                    </>}
                </div>
            </>} />
    );
}

/** The label lines beyond the macros that quick add takes, by nutrient catalog key. */
const QUICK_EXTRAS = [
    { key: "sugars", label: "Sugars", unit: "g" }, { key: "saturated", label: "Sat. fat", unit: "g" }, { key: "sodium", label: "Sodium", unit: "mg" },
];

interface QuickAddFormProps {
    /** A quick add on the plate to change: its values to start from, and the bar has only Update (through `onAdd`). */
    initial?: PlateItem;
    busy: boolean;
    plate: PlateSum;
    error: string | null;
    onAdd: (item: PlateItem) => void;
    /** Log this (or, with the form left empty, just the plate). */
    onLog: (item: PlateItem | null) => void;
}

/**
 * Calories and macros without a food, MacroFactor's quick add: calories first and big, what the macros add up to right
 * under it, the macros in three columns, a name; "Add to plate" and "Log" at the bottom. Errors sit on their field.
 */
function QuickAddForm({ initial, busy, plate, error: plateError, onAdd, onLog }: QuickAddFormProps) {
    const start = initial?.preview.nutrients;
    const [name, setName] = useState(initial?.body.name ?? "");
    const [kcal, setKcal] = useState(start ? String(start.kcal) : "");
    const [protein, setProtein] = useState(start ? String(start.proteinG) : "");
    const [fat, setFat] = useState(start ? String(start.fatG) : "");
    const [carbs, setCarbs] = useState(start ? String(start.carbsG) : "");
    const [tried, setTried] = useState(false);
    const detailed = usePreferences().preferences.loggingAids.detailedNutrients;
    const [extra, setExtra] = useState<Record<string, string>>(
        () => Object.fromEntries(QUICK_EXTRAS.map(x => [x.key, String(start?.other?.[x.key] ?? "")])));
    // Energy as the label says it: kcal, or kJ (European labels list both), kept in kcal.
    const [unit, setUnit] = useState<"kcal" | "kJ">("kcal");

    const typed = parseAmount(kcal);
    const k = typed === null || Number.isNaN(typed) || unit === "kcal" ? typed : Math.round(typed / 4.184);
    const kcalError = k === null || Number.isNaN(k) ? "Enter the energy." : null;
    const macro = (v: string) => parseAmount(v) ?? 0;
    const macroError = (v: string) => (tried && Number.isNaN(macro(v)) ? "Enter a number." : null);
    const [p, f, c] = [macro(protein), macro(fat), macro(carbs)];
    const extras = QUICK_EXTRAS.map(x => [x.key, parseAmount(extra[x.key] ?? "")] as const);
    const macrosOk = ![p, f, c, ...extras.map(([, v]) => v ?? 0)].some(Number.isNaN);
    const macroKcal = macrosOk ? Math.round(p * 4 + f * 9 + c * 4) : 0;
    const valid = !kcalError && macrosOk;
    const empty = [name, kcal, protein, fat, carbs, ...Object.values(extra)].every(v => !v.trim());

    function build(): PlateItem {
        // What the form doesn't show stays as it was; an emptied field is unknown again.
        const other = { ...start?.other };
        for (const [key, v] of extras) if (v === null) delete other[key]; else other[key] = v;
        const nutrients = { kcal: k ?? 0, proteinG: p, carbsG: c, fatG: f, fibreG: start?.fibreG ?? null, other };
        return plateItem({ name: name.trim() || null, nutrients }, {
            name: name.trim() || "Quick add", brand: null, foodId: null, grams: null,
            servingName: null, servingCount: null, nutrients, per100G: null,
        });
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        if (initial) { if (valid) onAdd(build()); else setTried(true); return; }
        if (valid) onLog(build());
        else if (empty && plate.count > 0) onLog(null);
        else setTried(true);
    }

    return (
        <form className="food-form food-sheet-form food-quick" onSubmit={submit} noValidate>
            <div className="food-energy-row">
                {/* In kJ the field shows what that is in kcal, where the unit would sit. */}
                <NumberField big label="Energy" value={kcal} onChange={setKcal} error={tried ? kcalError : null}
                    unit={unit === "kJ" && k != null && !Number.isNaN(k) && kcal.trim() ? `${formatKcal(k)} kcal` : ""}
                    hint={`Macro sum is ${formatKcal(macroKcal)} kcal`} />
                <span className="food-energy-unit">
                    <Select bare aria-label="Energy unit" value={unit} onChange={v => setUnit(v as "kcal" | "kJ")}
                        options={[{ value: "kcal", label: "kcal" }, { value: "kJ", label: "kJ" }]} />
                </span>
            </div>
            <div className="food-macro-fields">
                <NumberField label="Protein" unit="g" value={protein} onChange={setProtein} error={macroError(protein)} />
                <NumberField label="Fat" unit="g" value={fat} onChange={setFat} error={macroError(fat)} />
                <NumberField label="Carbs" unit="g" value={carbs} onChange={setCarbs} error={macroError(carbs)} />
            </div>
            <label className="tool-field">
                <span>Name</span>
                <input type="text" value={name} maxLength={120} placeholder="Optional, e.g. Restaurant dinner" onChange={e => setName(e.target.value)} />
            </label>
            {detailed && (
                <details className="food-quick-more" open={QUICK_EXTRAS.some(x => start?.other?.[x.key] != null) || undefined}>
                    <summary>More nutrients</summary>
                    <div className="food-macro-fields">
                        {QUICK_EXTRAS.map(x => (
                            <NumberField key={x.key} label={x.label} unit={x.unit} value={extra[x.key] ?? ""} placeholder="—"
                                onChange={v => setExtra(o => ({ ...o, [x.key]: v }))}
                                error={tried && Number.isNaN(parseAmount(extra[x.key] ?? "") ?? 0) ? "Enter a number." : null} />
                        ))}
                    </div>
                </details>
            )}
            <div className="food-sheet-foot">
                {plateError && <p className="food-error" role="alert">{plateError}</p>}
                <div className="food-foot-buttons food-foot-stack">
                    {initial ? (
                        <button type="submit" className="button-component green food-primary">Update</button>
                    ) : (
                        <>
                            <button type="button" className="button-component modern food-primary" disabled={busy}
                                onClick={() => { if (valid) onAdd(build()); else setTried(true); }}>
                                Add to plate
                            </button>
                            <button type="submit" className="button-component green food-primary" disabled={busy}>
                                {busy ? "Logging…" : logLabel(plate.count + (valid ? 1 : 0), plate.kcal + (valid ? k ?? 0 : 0))}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </form>
    );
}

const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB");

/** Where the target sits on a meter: three quarters along, so going over still shows (MacroFactor's). */
const TICK = 0.75;

/** What a described word matched ("rice → Rice, white, cooked"); tapping it offers the next best ones. */
function MatchPicker({ item, onPick }: { item: PlateItem; onPick: (index: number) => void }) {
    const { said, matches, index } = item.generic!;
    const text = <>{said}<InlineArrow />{item.preview.name}</>;
    if (matches.length < 2) return <span className="food-plate-match">{text}</span>;
    return (
        <span className="food-plate-match">
            <Menu label={`Matches for “${said}”`} trigger={<><span>{text}</span><ChevronDown size={14} aria-hidden /></>}
                actions={matches.map((m, i) => ({
                    label: m.food.name,
                    icon: i === index ? <Check size={16} /> : <span />,
                    onSelect: () => { if (i !== index) onPick(i); },
                }))} />
        </span>
    );
}

/** One food on the plate: its name and calories, and its amount as a text box you change in place. */
function PlateRow({ item, onChange, onEditQuick, onRemove }: {
    item: PlateItem;
    onChange: (item: PlateItem) => void;
    onEditQuick: () => void;
    onRemove: () => void;
}) {
    const unit = unitOf(item);
    const p = item.preview;
    const [text, setText] = useState(() => one(unit.kind === "serving" ? p.servingCount ?? 1 : p.grams ?? 0).replace(/,/g, ""));
    const q = parseAmount(text);
    const invalid = q === null || Number.isNaN(q) || q <= 0 || gramsFor(q, unit) > 10_000;
    const unitName = unit.kind === "serving" ? unit.serving.name : "g";
    const meta = (
        <span className="food-muted food-pick-amount">
            <span>{formatKcal(p.nutrients.kcal)}<KcalMark /></span>
            {p.grams == null ? <span>· Quick add</span> : unit.kind === "serving" ? <span>· {one(p.grams)} g</span> : null}
        </span>
    );
    return (
        <li className={`food-plate-item${item.generic ? " is-matched" : ""}`}>
            <span className="food-pick-icon"><FoodIcon name={p.name} icon={item.food?.icon} /></span>
            {item.food ? (
                <>
                    <span className="food-pick-text">
                        {item.generic
                            ? <MatchPicker item={item} onPick={i => onChange(swapMatch(item, i))} />
                            : <span className="food-pick-name"><FoodName name={p.name} brand={p.brand} /></span>}
                        {meta}
                    </span>
                    <label className={`food-plate-amount${invalid ? " has-error" : ""}`}>
                        <span className="sr-only">Amount of {p.name}{unit.kind === "serving" ? `, in ${unitName}` : ", in grams"}</span>
                        <input type="text" inputMode="decimal" autoComplete="off" value={text} aria-invalid={invalid || undefined}
                            size={Math.max(1, Math.min(5, text.length))}
                            onFocus={e => e.target.select()}
                            onChange={e => {
                                const v = e.target.value.replace(/\s/g, "");
                                if (!/^\d*[.,]?\d*$/.test(v)) return;
                                setText(v);
                                const n = parseAmount(v);
                                if (n !== null && !Number.isNaN(n) && n > 0 && gramsFor(n, unit) <= 10_000) onChange({ ...foodItem(item.food!, n, unit), generic: item.generic });
                            }} />
                        <span className="food-plate-unit" aria-hidden>{unitName}</span>
                    </label>
                </>
            ) : (
                <button type="button" className="food-plate-quick" onClick={onEditQuick}>
                    <span className="food-pick-text">
                        <span className="food-pick-name">{p.name}</span>
                        {meta}
                    </span>
                    <span className="food-plate-quick-edit"><Pencil size={14} aria-hidden /> Edit</span>
                </button>
            )}
            <button type="button" className="food-icon-btn food-plate-remove" aria-label={`Take ${p.name} off the plate`} onClick={onRemove}>
                <X size={15} aria-hidden />
            </button>
        </li>
    );
}

/**
 * MacroFactor's "Your plate": each item with its amount as a text box, then the nutrition. Plate: what the plate brings,
 * against the target when there is one (the tick), otherwise as its share of the day with the plate. Day: where the
 * day ends up with the plate, against the target; without one there's nothing to measure, so the number stands alone.
 */
function PlateView({ plate, totals, day, targets, date, at, onAdd, onChange, onEditQuick, onRemove }: {
    plate: PlateItem[];
    totals: NutrientsData;
    /** What's logged today, without the plate. */
    day: NutrientsData;
    targets: NutritionTargetsData | null;
    date: string;
    at: Date;
    onAdd: (food: FoodData, grams: number) => void;
    onChange: (key: string, item: PlateItem) => void;
    onEditQuick: (item: PlateItem) => void;
    onRemove: (key: string) => void;
}) {
    const [scope, setScope] = useState<"plate" | "day">("plate");
    return (
        <div className="food-plate">
            <ul className="food-plate-items">
                {plate.map(i => (
                    <PlateRow key={`${i.key}:${i.generic?.index ?? ""}`} item={i} onChange={item => onChange(i.key, item)} onEditQuick={() => onEditQuick(i)} onRemove={() => onRemove(i.key)} />
                ))}
            </ul>
            <PlateExtras date={date} at={at} onAdd={onAdd}
                plate={plate.map(p => ({ foodId: p.body.foodId || null, grams: p.preview.grams ?? 0 }))} />
            <section className="food-nutrition" aria-labelledby="food-nutrition-heading">
                <div className="food-section-head">
                    <h3 id="food-nutrition-heading" className="food-section-title">Nutrition</h3>
                    <ScopeSwitch label="Show" value={scope} onChange={setScope}
                        options={[{ value: "plate", label: "Plate" }, { value: "day", label: "Day" }]} />
                </div>
                <ul className="food-ncards">
                    {NUTRIENT_ROWS.map(r => {
                        const target = targets?.[r.key] ?? null;
                        const show = r.key === "kcal" ? formatKcal : formatGrams;
                        const onPlate = totals[r.key];
                        const withPlate = day[r.key] + onPlate;
                        const value = scope === "plate" ? onPlate : withPlate;
                        // One bar, one number: the value against the target, or (the plate, no target) its share of the day.
                        const width = target != null && target > 0 ? Math.min(1, (value / target) * TICK)
                            : scope === "plate" && withPlate > 0 ? onPlate / withPlate : null;
                        const text = scope === "plate"
                            ? `${show(onPlate)} ${r.unit} in plate`
                            : target != null ? `${show(withPlate)} / ${show(target)} ${r.unit}` : `${show(withPlate)} ${r.unit} today`;
                        return (
                            <li key={r.key} className={`food-ncard ${r.cls}`}>
                                <span className="food-ncard-label">{r.label}</span>
                                <span className="food-ncard-value">{text}</span>
                                {width == null ? <span className="food-meter-none">No target</span> : (
                                    <span className="food-meter" aria-hidden>
                                        <span className="food-meter-fill" style={{ width: `${width * 100}%` }} />
                                        {target != null && <span className="food-meter-tick" style={{ left: `${TICK * 100}%` }} />}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </section>
            {/* As on a food: every nutrient the plate brings, partial where only some of its foods list one. */}
            <NutrientBreakdown n={totals} items={plate.map(p => p.preview.nutrients)} targets={targets} date={date} headingId="food-plate-nutrients" />
        </div>
    );
}
export default AddFoodDialog;

type LibrarySort = "created" | "modified" | "az" | "za";

/** The library's order: newest first (added or changed), or by name. Foods without dates keep the server's order. */
function sortLibrary(list: FoodData[], by: LibrarySort): FoodData[] {
    const time = (d?: string | null) => (d ? Date.parse(d) : 0);
    const sorted = [...list];
    if (by === "az") sorted.sort((a, b) => a.name.localeCompare(b.name));
    else if (by === "za") sorted.sort((a, b) => b.name.localeCompare(a.name));
    else if (by === "created") sorted.sort((a, b) => time(b.createdAt) - time(a.createdAt));
    else sorted.sort((a, b) => time(b.updatedAt) - time(a.updatedAt));
    return sorted;
}
