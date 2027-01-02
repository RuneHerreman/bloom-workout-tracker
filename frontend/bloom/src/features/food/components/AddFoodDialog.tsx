import SheetActions from "../../../components/ui/SheetActions.tsx";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownWideNarrow, BookOpen, ListFilter, MessageSquareText, ChevronLeft, CookingPot, Pencil, Plus, Rocket, ScanBarcode, Search, Share2, UtensilsCrossed, X, Check, ChevronDown } from "../../../components/icons/index.tsx";
import ListCard, { ListCardItem } from "../../../components/ui/ListCard.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import { locale, t } from "../../../i18n/index.ts";
import type { EditorKind } from "./RecipeEditor.tsx";
import type { RecipeDraft } from "../recipeDraft.ts";
import type { FoodData, NutrientsData, NutritionTargetsData, ProductData, RecentFoodData, ParsedPartData, SavedMealData, ServingSizeData, SearchFoodsOutput, ParsedGenericData } from "../types.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { useToast } from "../../../context/ToastContext.tsx";
import Button from "../../../components/ui/Button.tsx";
import TimePicker from "../../../components/ui/TimePicker.tsx";
import Input from "../../../components/ui/Input.tsx";
import Field from "../../../components/ui/Field.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import { Calendar } from "../../../components/ui/DatePicker.tsx";
import { localToday } from "../../body/api.ts";
import {
    createFood, createSavedMeal, getFoodDay, getTargets, parseMealText, peekFoods, deleteFood, deleteSavedMeal, getFoods, getPicks, getSavedMeals, peekPicks, type Picks, saveDatabaseFood, searchFoods, updateFood,
} from "../api.ts";
import { canScanBarcodes, isBarcode } from "../barcode.ts";
import { logPlateItems, logSavedMeal } from "../outbox.ts";
import { productBody, unsavedFood } from "../products.ts";
import { buildRecipeFile, shareRecipe } from "../recipeShare.ts";
import { addNutrients, describeAmount, fill, formatGrams, formatKcal, gramsFor, nutrientsFor, parseAmount, sumNutrients, type AmountUnit } from "../foodMath.ts";
import { atTime, hourLabel } from "../timeline.ts";
import AmountForm from "./AmountForm.tsx";
import QuickAddForm from "./QuickAddForm.tsx";
import { foodItem, ideaProduct, isQuickFood, logLabel, plateItem, quickItem, type PlateItem } from "./plate.ts";
import DescribeMeal from "./DescribeMeal.tsx";
import { aliasFor, rememberAlias } from "../aliases.ts";
import Menu from "../../../components/ui/Menu.tsx";
import InlineArrow from "../../../components/ui/InlineArrow.tsx";
import BarcodeScanner from "./BarcodeScanner.tsx";
import FoodForm, { IconPicker } from "./FoodForm.tsx";
import { iconFor } from "../foodIcons.ts";
import { isStrongMatch, matchTier, rankFoods, searchWords, TYPO } from "../foodSearch.ts";
import { FoodIcon } from "./FoodIcon.tsx";
import { ScopeSwitch } from "./FoodFacts.tsx";
import NutrientBreakdown from "./NutrientBreakdown.tsx";
import { MealOffers, PlateExtras, type OfferedFood } from "./Recommendations.tsx";
import Select from "../../../components/ui/Select.tsx";
import { FoodName, KcalMark, NUTRIENT_ROWS } from "./Macro.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";

interface AddFoodDialogProps {
    date: string;
    /** When it's eaten: the timeline hour picked, or now. Can be changed in the sheet. */
    at: Date;
    /** The day's targets and what's logged already, for the running total. */
    targets: NutritionTargetsData | null;
    dayTotals: NutrientsData;
    /** Open straight on the barcode scanner (the scan button next to the page's search). */
    scan?: boolean;
    /** Open on this part of the library. */
    library?: EditorKind;
    /** With `library`: open one in the editor ("new" for a new one, filled in from `draft` when there is one). */
    edit?: { id: string; draft?: RecipeDraft };
    /** Only pick one food, for the recipe or meal editor: no plate, nothing is logged. */
    picker?: { onPick: (item: PlateItem) => void; recipes: boolean };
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
    /** `product`: the food isn't in your foods yet; it's saved when it's used. */
    | { kind: "amount"; food: FoodData; last?: RecentFoodData; product?: ProductData }
    | { kind: "quick-again"; item: PlateItem }
    | { kind: "quick-edit"; item: PlateItem }
    | { kind: "edit"; food: FoodData }
    | { kind: "plate" }
    /** A recipe or meal being made or changed; `id` is "new" for a new one. */
    | { kind: "editor"; editor: EditorKind; id: string; draft?: RecipeDraft };

// The editor picks its foods with this same sheet, so it's loaded when it's opened.
const RecipeEditor = lazy(() => import("./RecipeEditor.tsx"));

/** A food in a list, on the plate or in the picks: its id, or the product it is while it has none. */
const keyOf = (f: FoodData) => f.externalId ?? f.id;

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

/** An amount of one of your foods from a description: its portion when it has the one written, else grams. */
function ownItem(food: FoodData, amount: { grams: number; servingName: string | null; servingCount: number | null }, said: string, others: FoodData[]): PlateItem {
    const serving = food.servings.find(s => s.name === amount.servingName);
    const item = serving && amount.servingCount ? foodItem(food, amount.servingCount, { kind: "serving", serving }) : foodItem(food, amount.grams, { kind: "grams" });
    return others.length > 0 ? { ...item, others: { said, foods: others } } : item;
}

/** Another of your foods for the same words, keeping the amount; remembered for the next description. */
function swapOwn(item: PlateItem, food: FoodData): PlateItem {
    const { said, foods } = item.others!;
    rememberAlias(said, food.id);
    const count = item.preview.servingCount;
    return ownItem(food, { grams: item.preview.grams ?? 0, servingName: item.preview.servingName, servingCount: count }, said,
        [item.food!, ...foods.filter(f => f.id !== food.id)].filter(f => f.id !== food.id));
}

/** An item whose product is in your foods now, so it can be logged by id. */
const withSaved = (item: PlateItem, food: FoodData): PlateItem =>
    ({ ...item, body: { ...item.body, foodId: food.id }, preview: { ...item.preview, foodId: food.id }, food, product: undefined, generic: undefined });

/** Saves the plate's database foods to your foods (one saved before comes back), so they can be logged by id. */
async function saveGeneric(items: PlateItem[]): Promise<PlateItem[]> {
    return Promise.all(items.map(async item => {
        if (item.product) return withSaved(item, await saveDatabaseFood(productBody(item.product)));
        if (!item.generic) return item;
        const saved = await saveDatabaseFood(productBody(item.generic.matches[item.generic.index].food));
        if (item.generic.index > 0) rememberAlias(item.generic.said, saved.id);
        return withSaved(item, saved);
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

/** The skeleton's height: about the meals and picks that take its place. */
const PICKS_HEIGHT = "26rem";
/** How many recent foods the sheet lists; the rest only remember last time's amount. */
const RECENT_SHOWN = 10;
/** Your foods and the common ones come from our own server at once; Open Food Facts is asked when typing pauses. */
const LOCAL_DELAY_MS = 80;
const SEARCH_DELAY_MS = 300;
const NUTRIENT_NAMES = { kcal: "calories", proteinG: "protein", carbsG: "carbs", fatG: "fat" } as const;

/** A recipe can't go in a recipe. */
const canPick = (f: FoodData, picker: AddFoodDialogProps["picker"]) => !picker || (!isQuickFood(f) && (picker.recipes || !f.recipe));

/** Whether every word typed is in the name or the brand, in any order; shown at once, before the server answers. */
const matches = (f: FoodData, q: string) => (isBarcode(q) ? f.externalId === q : matchTier(f, q) < TYPO);

/** Where a database food comes from, as the list and notices name it. */
const sourceName = (p: ProductData) => (p.source === "Generic" ? (p.dataset ?? t("The generic food data")) : "Open Food Facts");

/** The credit the licences ask for (#275, #276), for the datasets among these foods; empty for USDA's and Open Food Facts'. */
function dataCredit(items: ProductData[]): string {
    const credits = [
        items.some(p => p.dataset === "BLS") && "BLS 4.0, Max Rubner-Institut (CC BY 4.0)",
        items.some(p => p.dataset === "Ciqual") && "Anses. 2025. Ciqual French food composition table",
        items.some(p => p.dataset === "NEVO") && "NEVO-online 2025/9.0, RIVM (CC BY 4.0)",
    ].filter(Boolean);
    return credits.length > 0 ? t("Food data: {value}", { value: credits.join("; ") }) : "";
}

/** "Open Food Facts has no calories for this product." or a hint that the values look off. */
function productNotice(p: ProductData): string {
    const missing = (Object.keys(NUTRIENT_NAMES) as (keyof typeof NUTRIENT_NAMES)[])
        .filter(k => p.per100G[k] == null).map(k => NUTRIENT_NAMES[k]);
    if (missing.length === 0) return t("Some values from {value} look off. Check them against the label before saving.", { value: sourceName(p) });
    const list = missing.length === 1 ? missing[0] : t("{value} and {value2}", { value: missing.slice(0, -1).join(", "), value2: missing.at(-1) ?? "" });
    return t("{value} has no {list} for this {value2}. Fill in what's missing from the label.", { value: sourceName(p), list, value2: p.source === "Generic" ? "food" : "product" });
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
        ? <span className="food-pick-kcal"><span aria-hidden>–</span><span className="sr-only">{t("no calories")}</span></span>
        : <span className="food-pick-kcal"><b className="ui-label">{formatKcal(value)}</b><KcalMark /></span>;
}

/**
 * Pick one of your foods, a product from Open Food Facts (search or barcode) or make one, say how much and put it on
 * the plate; or quick add. Log puts everything on the plate in the day at the sheet's time.
 */
function AddFoodDialog({ date: initialDate, at: initialAt, targets: pageTargets, dayTotals: pageTotals, scan, library, edit, picker, onClose: onLeave, onLogged }: AddFoodDialogProps) {
    const { showToast } = useToast();
    /** The day it goes on: the page's, or another one picked in the When popup. */
    const [date, setDate] = useState(initialDate);
    const [when, setWhen] = useState(false);
    const whenButton = useRef<HTMLButtonElement>(null);
    // Another day: its own targets and what's logged on it, for the running total.
    const [other, setOther] = useState<{ date: string; targets: NutritionTargetsData | null; totals: NutrientsData } | null>(null);
    useEffect(() => {
        if (date === initialDate) return;
        let live = true;
        Promise.all([getTargets(date).then(entry => entry.targets).catch(() => null), getFoodDay(date).then(d => d.totals).catch(() => sumNutrients([]))])
            .then(([entry, totals]) => { if (live) setOther({ date, targets: entry, totals }); });
        return () => { live = false; };
    }, [date, initialDate]);
    const elsewhere = date !== initialDate ? (other?.date === date ? other : null) : null;
    const targets = date === initialDate ? pageTargets : elsewhere?.targets ?? null;
    const dayTotals = date === initialDate ? pageTotals : elsewhere?.totals ?? sumNutrients([]);
    const scanning = useMemo(() => canScanBarcodes(), []);
    // MacroFactor's order: Scan first (where there's a camera), then Search, Describe, Quick add, Library.
    const [tab, setTab] = useState<"scan" | "foods" | "describe" | "quick" | "library">(scan && scanning ? "scan" : library ? "library" : "foods");
    const [libKind, setLibKind] = useState<"recipes" | "foods" | "meals">(library ?? "foods");
    const [libSort, setLibSort] = useState<LibrarySort>("created");
    const [libFilter, setLibFilter] = useState("");
    const [at, setAt] = useState(initialAt);
    const [plate, setPlate] = useState<PlateItem[]>([]);
    const [logging, setLogging] = useState(false);
    const [plateError, setPlateError] = useState<string | null>(null);
    const [step, setStep] = useState<Step>(() => (library && edit ? { kind: "editor", editor: library, ...edit } : { kind: "pick" }));
    const [foods, setFoods] = useState<FoodData[] | null>(() => peekFoods() ?? null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const [online, setOnline] = useState<OnlineSearch | null>(null);
    /** The same search without Open Food Facts, which is there first. */
    const [near, setNear] = useState<OnlineSearch | null>(null);
    /** A search that found nothing, handed to "Describe what you ate". */
    const [toDescribe, setToDescribe] = useState("");
    const [pickError, setPickError] = useState<string | null>(null);
    const [savedMeals, setSavedMeals] = useState<SavedMealData[]>([]);
    const [mealsLoaded, setMealsLoaded] = useState(false);
    /** The plate's "Save as meal": null when closed, else the name being typed. */
    const [mealName, setMealName] = useState<string | null>(null);
    const [mealIcon, setMealIcon] = useState<string | null>(null);
    const [pickingMealIcon, setPickingMealIcon] = useState(false);
    const [plateNote, setPlateNote] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
    const { loggingAids: { recentFoodsFirst: recentFirst, describeMeal }, feedback: { foodSuggestions } } = usePreferences().preferences;
    const [picks, setPicks] = useState<Picks | null>(() => peekPicks(initialDate, initialAt) ?? null);
    const recent = picks?.recent ?? null;
    const [described, setDescribed] = useState<ParsedPartData[]>([]);

    useEffect(() => {
        getFoods().then(setFoods).catch(e => { setFoods([]); setLoadError((e as { error?: string })?.error ?? t("Couldn't load your foods.")); });
        if (!picker) getSavedMeals().then(setSavedMeals).catch(() => {}).finally(() => setMealsLoaded(true));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // What you usually eat around this hour. Listed unless "Recent foods first" is off; last time's amounts always help.
    const hour = at.getHours();
    useEffect(() => {
        let live = true;
        void getPicks(date, atTime(date, hour, at.getMinutes()), localToday(), foodSuggestions && !picker).then(p => { if (live) setPicks(p); });
        return () => { live = false; };
    }, [date, hour, foodSuggestions]); // eslint-disable-line react-hooks/exhaustive-deps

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
            setPlateError((err as { error?: string })?.error ?? t("Couldn't log the plate, try again."));
            setLogging(false);
            return null;
        }
    }

    async function logAll(extra: PlateItem[] = []) {
        const logged = await logPlate(extra);
        if (logged) onLogged("queued", { ...logged, date });
    }

    const addToPlate = (item: PlateItem) => {
        if (picker) {
            // A recipe or meal holds foods; a quick add has none.
            if (item.food) void pickForEditor(item);
            return;
        }
        putOnPlate([item]); setStep({ kind: "pick" }); setQuery("");
    };
    /** The recipe or meal editor works with foods you have: a product is saved first. */
    async function pickForEditor(item: PlateItem) {
        if (logging) return;
        setLogging(true);
        setPlateError(null);
        try {
            const [saved] = await saveGeneric([item]);
            picker!.onPick(saved);
            onClose();
        } catch (err) {
            setPlateError((err as { error?: string })?.error ?? t("Couldn't save that food, try again."));
            setLogging(false);
        }
    }
    /** On the plate at once; products are saved to your foods behind it, so Log doesn't have to wait for that. */
    function putOnPlate(items: PlateItem[]) {
        setPlate(list => [...list, ...items]);
        for (const { key, product } of items) {
            if (!product) continue;
            saveDatabaseFood(productBody(product)).then(food => {
                knowFood(food);
                setPlate(list => list.map(i => (i.key === key && i.product ? withSaved(i, food) : i)));
            }).catch(() => { /* Log tries again, and says so when that fails */ });
        }
    }
    const knowFood = (food: FoodData) => setFoods(list => (list?.some(f => f.id === food.id) ? list : [...(list ?? []), food]));
    /** Closing from the editor asks about unsaved changes first. */
    const leavingEditor = useRef<((go: () => void) => void) | null>(null);
    const leave = (go: () => void) => (leavingEditor.current ? leavingEditor.current(go) : go());
    const onClose = () => leave(onLeave);
    /** To the recipe or meal editor, and from it back to the library. */
    const openEditor = (editor: EditorKind, id = "new") => setStep({ kind: "editor", editor, id });
    function toLibrary(kind: EditorKind) { setTab("library"); setLibKind(kind); setStep({ kind: "pick" }); }
    async function editorDone(kind: EditorKind) {
        try {
            if (kind === "recipes") setFoods(await getFoods()); else setSavedMeals(await getSavedMeals());
        } catch { /* saved; the list is read again the next time */ }
        toLibrary(kind);
    }
    const pickable = (f: FoodData) => canPick(f, picker);
    /** A plate item changed from the plate keeps its place. */
    const updateOnPlate = (key: string, item: PlateItem) => setPlate(list => list.map(i => (i.key === key ? { ...item, key } : i)));

    const q = query.trim().toLowerCase();

    /** A suggestion or usual meal: its foods on the plate, shown so they can be changed before logging. */
    function addMeal(items: OfferedFood[]) {
        putOnPlate(items.map(({ food, idea, grams }) => {
            if (food) return isQuickFood(food) ? quickItem(food, grams) : foodItem(food, grams, { kind: "grams" });
            const product = ideaProduct(idea);
            return { ...foodItem(unsavedFood(product), grams, { kind: "grams" }), product };
        }));
        setStep({ kind: "plate" });
    }

    /** A typed description (#135): what matched goes on the plate, still to be checked and logged. */
    async function describe(text: string) {
        const parts = await parseMealText({ text, today: localToday(), at: at.toISOString() });
        const items = parts.flatMap(p => {
            // What you changed this word to last time, when it's still one of your foods.
            const aliasId = aliasFor(p.name);
            const alias = aliasId ? foods?.find(f => f.id === aliasId) : undefined;
            const first = p.items[0]?.food;
            const at = p.generic[0] ?? p.items[0];
            if (alias && first?.id !== alias.id && at?.grams != null && p.items.length <= 1)
                return [ownItem(alias, { grams: at.grams, servingName: at.servingName, servingCount: at.servingCount }, p.name,
                    [...(first ? [first] : []), ...p.others].filter(f => f.id !== alias.id))];
            if (p.generic.length) return [genericItem(p.name, p.generic, 0, p.generic[0])];
            return p.items.flatMap(({ food, name, grams, servingName, servingCount, nutrients }) => {
                if (food && grams != null) return [ownItem(food, { grams, servingName, servingCount }, p.name, p.items.length === 1 ? p.others : [])];
                return nutrients
                    ? [plateItem({ name, nutrients }, { name, brand: null, foodId: null, grams: null, servingName: null, servingCount: null, nutrients, per100G: null })]
                    : [];
            });
        });
        setPlate(list => [...list, ...items]);
        setDescribed(parts);
        setToDescribe("");
    }

    // Open Food Facts (through the server) once typing pauses. Offline, own foods are all there is.
    useEffect(() => {
        if (q.length < 2) return;
        let live = true;
        const local = window.setTimeout(() => {
            // A barcode is only in Open Food Facts; offline there's no server to ask.
            if (isBarcode(q) || !navigator.onLine) return;
            searchFoods(q, { local: true }).then(result => { if (live) setNear({ query: q, result }); }).catch(() => {});
        }, LOCAL_DELAY_MS);
        const timer = window.setTimeout(() => {
            if (!navigator.onLine) { setOnline({ query: q, result: null }); return; }
            searchFoods(q)
                .then(result => { if (live) setOnline({ query: q, result }); })
                .catch(() => { if (live) setOnline({ query: q, result: null }); });
        }, SEARCH_DELAY_MS);
        return () => { live = false; window.clearTimeout(local); window.clearTimeout(timer); };
    }, [q]);

    const current = q.length >= 2 && online?.query === q ? online : null;
    const searching = q.length >= 2 && !current;
    const unavailable = !!current && (current.result === null || current.result.onlineUnavailable);
    // While the next answer is on its way the last one stays, so the list doesn't blink empty between keystrokes.
    const answer = useMemo(() => {
        if (q.length < 2) return null;
        if (current || near?.query !== q || !near.result) return (current ?? online ?? near)?.result ?? null;
        // Common foods are there already; the products of the last answer that still fit wait under them for the new ones.
        const waiting = (online?.result?.products ?? []).filter(p => p.source === "OpenFoodFacts" && matchTier(p, q) < TYPO
            && !near.result!.products.some(n => n.externalId === p.externalId));
        return { ...near.result, products: [...near.result.products, ...waiting] };
    }, [q, current, online, near]);
    const products = answer?.products ?? [];

    // Your foods: best match first, then the ones you usually eat at this hour.
    const own = useMemo(() => {
        const local = (foods ?? []).filter(f => canPick(f, picker) && (!q || matches(f, q)));
        const fromServer = (answer?.foods ?? []).filter(f => canPick(f, picker) && !local.some(l => l.id === f.id));
        const all = [...local, ...fromServer];
        return isBarcode(q) ? all : rankFoods(all, q, recent ?? []);
    }, [foods, q, answer, recent, picker]);
    // Yours come first, unless they're only guesses at a typo you never logged and a database has what was typed.
    const strong = !q || isBarcode(q) ? own : own.filter(f => isStrongMatch(f, q, recent ?? []));
    const weak = own.filter(f => !strong.includes(f));

    const recents = recentFirst && !q ? (recent ?? []).filter(r => pickable(r.food)).slice(0, RECENT_SHOWN) : [];
    /** How much of a food you had last time, so picking it from the search or the library starts there too. */
    const lastAmount = (food: FoodData) => recent?.find(r => r.food.id === food.id);
    const meals = savedMeals.filter(m => !q || searchWords(q).every(w => searchWords(m.name).join(" ").includes(w)));
    const lf = libFilter.trim().toLowerCase();
    // Library: what you made yourself (your own foods, your recipes), not every food you once logged from a database.
    const libFoods = sortLibrary((foods ?? []).filter(f => pickable(f) && (libKind === "recipes" ? !!f.recipe : f.source === "Manual" && !f.recipe) && (!lf || matches(f, lf))), libSort);
    const libMeals = savedMeals.filter(m => !lf || m.name.toLowerCase().includes(lf));

    // The saved meals and your own foods: in the Library tab all of them, in Search the ones that match.
    function mealSection(list: SavedMealData[]) {
        return (
                                <section aria-label={t("Saved meals")}>
                                    <h3 className="ui-stat-group-label food-pick-heading">{t("Saved meals")}</h3>
                                    <ListCard flat>
                                        {list.map(m => (
                                            <ListCardItem key={m.id} leading={<span className="food-pick-icon"><FoodIcon name={m.name} icon={m.icon} /></span>} trailing={<Kcal value={m.totals.kcal} />}
                                                onClick={() => logMeal(m)}
                                                actions={
                                                    <>
                                                        <Button variant="ghost" className={`food-saved-delete${confirmDelete === m.id ? " is-confirming" : ""}`}
                                                            onClick={() => removeMeal(m)} onBlur={() => setConfirmDelete(c => (c === m.id ? null : c))}
                                                            aria-label={confirmDelete === m.id ? t("Delete {name}? Tap again", { name: m.name }) : t("Delete {name}", { name: m.name })}>{confirmDelete === m.id ? t("Delete?") : <X size={14} aria-hidden />}</Button>
                                                        <Menu label={t("Actions for {name}", { name: m.name })} actions={[
                                                            { label: t("Edit"), icon: <Pencil size={16} />, onSelect: () => openEditor("meals", m.id) },
                                                        ]} />
                                                    </>
                                                }>
                                                <span className="food-pick-text">
                                                    <span className="food-pick-name">{m.name}</span>
                                                    <span className="food-muted food-pick-amount">
                                                        {`${m.items.length} ${m.items.length === 1 ? "food" : "foods"}`}
                                                    </span>
                                                </span>
                                            </ListCardItem>
                                        ))}
                                    </ListCard>
                                </section>
                            );
    }
    function foodSection(list: FoodData[], heading: boolean, title = t("Your foods")) {
        return (
                                <section aria-label={title}>
                                    {heading && <h3 className="ui-stat-group-label food-pick-heading">{title}</h3>}
                                    <ListCard flat>
                                        {list.map(f => (
                                            <ListCardItem key={f.id} leading={<span className="food-pick-icon"><FoodIcon name={f.name} icon={f.icon} /></span>} trailing={<Kcal value={f.servings[0] ? nutrientsFor(f.per100G, f.servings[0].grams).kcal : f.per100G.kcal} />} onClick={() => setStep({ kind: "amount", food: f, last: lastAmount(f) })}
                                                actions={f.recipe && !picker ? <Menu label={t("Actions for {name}", { name: f.name })} actions={[
                                                    { label: t("Edit"), icon: <Pencil size={16} />, onSelect: () => openEditor("recipes", f.id) },
                                                    { label: t("Share"), icon: <Share2 size={16} />, onSelect: () => void share(f) },
                                                ]} /> : undefined}>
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

    async function share(recipe: FoodData) {
        const result = await shareRecipe(buildRecipeFile(recipe, foods ?? []));
        if (result === "downloaded") showToast({ message: t("Saved “{name}” as a file to send", { name: recipe.name }) });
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
            setPlateError((err as { error?: string })?.error ?? t("Couldn't save the meal, try again."));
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
            setPickError((err as { error?: string })?.error ?? t("Couldn't log that meal, try again."));
        }
    }

    async function removeMeal(saved: SavedMealData) {
        if (confirmDelete !== saved.id) { setConfirmDelete(saved.id); return; }
        setConfirmDelete(null);
        try {
            await deleteSavedMeal(saved.id);
            setSavedMeals(list => list.filter(m => m.id !== saved.id));
        } catch (err) {
            setPickError((err as { error?: string })?.error ?? t("Couldn't delete that meal, try again."));
        }
    }

    function pickProduct(product: ProductData) {
        setPickError(null);
        // Looking at a food doesn't save it: only putting it on the plate, logging it or changing it does.
        setStep(product.complete ? { kind: "amount", food: unsavedFood(product), product } : { kind: "product", product });
    }

    /** The food of the amount step in your foods, saved first when it's still a product. */
    async function owned(food: FoodData, product?: ProductData): Promise<FoodData> {
        if (!product) return food;
        const saved = await saveDatabaseFood(productBody(product));
        knowFood(saved);
        return saved;
    }

    /** Changing a product's values makes it yours first. */
    async function editFood(food: FoodData, product?: ProductData) {
        try {
            setStep({ kind: "edit", food: await owned(food, product) });
        } catch (err) {
            setPlateError((err as { error?: string })?.error ?? t("Couldn't save that food, try again."));
        }
    }

    /** One of the picks: a food opens on last time's amount, a quick add on last time's values. */
    const pickRecent = (r: RecentFoodData) => setStep(isQuickFood(r.food)
        ? { kind: "quick-again", item: quickItem(r.food, r.grams) }
        : { kind: "amount", food: r.food, last: r });

    /** Adds a portion to one of your foods, from the amount step. */
    async function addPortion(from: FoodData, portion: ServingSizeData, product?: ProductData): Promise<ServingSizeData> {
        const food = await owned(from, product);
        const saved = await updateFood(food.id, {
            name: food.name, brand: food.brand, per100G: food.per100G, servings: [...food.servings, portion], icon: food.icon,
        });
        setFoods(list => (list ?? []).map(f => (f.id === saved.id ? saved : f)));
        setPicks(p => p && { ...p, recent: p.recent.map(r => (r.food.id === saved.id ? { ...r, food: saved } : r)) });
        setStep(s => (s.kind === "amount" && s.food.id === from.id ? { ...s, food: saved, product: undefined } : s));
        return saved.servings.find(s => s.name === portion.name) ?? portion;
    }

    const title =
        step.kind === "new" ? t("New food")
        : step.kind === "product" ? step.product.name
        : step.kind === "edit" ? t("Edit {name}", { name: step.food.name })
        : step.kind === "amount" ? step.food.name
        : step.kind === "plate" ? t("Your plate")
        : step.kind === "editor" ? (step.editor === "recipes" ? step.id === "new" ? t("New recipe") : t("Edit recipe") : step.id === "new" ? t("New meal") : t("Edit meal"))
        : step.kind === "quick-edit" || step.kind === "quick-again" ? t("Quick add")
        : t("Add food");
    const typedBarcode = isBarcode(q);
    const nothingFound = !!q && own.length === 0 && products.length === 0 && meals.length === 0 && !searching;
    const back = step.kind === "quick-edit" ? () => setStep({ kind: "plate" })
        : step.kind === "amount" || step.kind === "plate" || step.kind === "quick-again" ? () => setStep({ kind: "pick" }) : undefined;
    const plateSum = { count: plate.length, kcal: plateTotals.kcal };
    const logButton = plate.length > 0 && (
        <Button variant="primary" className="food-dock-log" disabled={logging} onClick={() => logAll()}>
            {(plate.length === 1 ? t("Log {count} food", { count: plate.length }) : t("Log {count} foods", { count: plate.length }))}
        </Button>
    );

    return (
        <Overlay title={title} onClose={onClose} panelClassName="food-dialog food-sheet">
            {/* One bar, MacroFactor's: (close) · time · the day with this plate · the plate. */}
            {/* Picking for a recipe or meal: no time or plate, so the title sits beside the close button. */}
            {picker && <div className="food-sheet-bar"><p className="food-step-name">{title}</p></div>}
            <div className="food-sheet-bar" hidden={!!picker}>
                {/* A pill showing the time and day; tapping it opens When: the kit calendar and the time (a bottom sheet on phones). */}
                <span className="food-sheet-time">
                    <button ref={whenButton} type="button" className="food-sheet-time-btn" aria-haspopup="dialog" aria-expanded={when}
                        onClick={() => setWhen(o => !o)}>
                        <b>{timeValue(at)}</b>
                        <span className="food-sheet-day">{new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" })}</span>
                        <span className="sr-only">{t(", change the day or time")}</span>
                    </button>
                </span>
                {when && (
                    <Sheet title={t("When")} anchor={whenButton} width={17.5} onClose={() => { setWhen(false); whenButton.current?.focus(); }}>
                        <div className="food-when">
                            <Field label={t("Time")}>
                                <TimePicker required value={timeValue(at)} onChange={v => {
                                    const [h, m] = v.split(":").map(Number);
                                    if (Number.isFinite(h) && Number.isFinite(m)) setAt(atTime(date, h, m));
                                }} />
                            </Field>
                            <Calendar value={date} onPick={d => { setDate(d); setAt(atTime(d, at.getHours(), at.getMinutes())); }} />
                            <SheetActions>
                                <Button variant="primary" onClick={() => { setWhen(false); whenButton.current?.focus(); }}>{t("Done")}</Button>
                            </SheetActions>
                        </div>
                    </Sheet>
                )}
                <span className="food-sheet-kcal">
                    {/* The same pill with or without a target: without one the ring is an empty track. */}
                    <KcalRing share={targets ? fill(withPlate.kcal, targets.kcal) : 0} />
                    <span aria-hidden><b>{formatKcal(withPlate.kcal)}</b>{targets ? ` / ${formatKcal(targets.kcal)}` : ""}</span>
                    <span className="sr-only">{targets ? t("The day with this plate: {kcal} of {target} kcal", { kcal: formatKcal(withPlate.kcal), target: formatKcal(targets.kcal) }) : t("The day with this plate: {kcal} kcal", { kcal: formatKcal(withPlate.kcal) })}</span>
                </span>
                <button type="button" className={`food-sheet-plate${plate.length ? " has-food" : ""}`} disabled={plate.length === 0}
                    aria-pressed={step.kind === "plate"} onClick={() => leave(() => setStep(s => (s.kind === "plate" ? { kind: "pick" } : { kind: "plate" })))}>
                    <UtensilsCrossed size={15} aria-hidden /> <span className="food-sheet-plate-word">{t("Plate")}</span> <span className="food-sheet-count">{plate.length}</span>
                </button>
            </div>

            {/* A food has its own title row (FoodDetail). */}
            {step.kind !== "pick" && step.kind !== "amount" && step.kind !== "editor" && (
                <div className={`food-step-title${step.kind === "plate" ? " is-plate" : ""}`}>
                    {back && (
                        <Button variant="ghost" iconOnly icon={<ChevronLeft size={20} aria-hidden />} label={t("Back")} onClick={back} />
                    )}
                    <p className="food-step-name">
                        {step.kind === "product" ? <FoodName name={step.product.name} brand={step.product.brand} />
                            : title}
                    </p>
                </div>
            )}

            {step.kind === "pick" && (
                <Segmented label={t("How to add")} tabs fill value={tab} onChange={next => { setTab(next); if (next === "describe") setQuery(""); }} options={[
                    ...(scanning ? [{ value: "scan" as const, label: t("Scan"), icon: <ScanBarcode size={16} aria-hidden /> }] : []),
                    { value: "foods" as const, label: t("Search"), icon: <Search size={16} aria-hidden /> },
                    // A recipe or meal is built from picked foods: nothing to describe or quick add.
                    ...(describeMeal && !picker ? [{ value: "describe" as const, label: t("Describe"), icon: <MessageSquareText size={16} aria-hidden /> }] : []),
                    ...(!picker ? [{ value: "quick" as const, label: t("Quick add"), icon: <Rocket size={16} aria-hidden /> }] : []),
                    { value: "library" as const, label: t("Library"), icon: <BookOpen size={16} aria-hidden /> },
                ]} />
            )}

            {step.kind === "pick" && tab === "foods" && (
                <div className="food-pick">
                    {loadError && <p className="ui-field-hint error" role="alert">{loadError}</p>}
                    {pickError && <p className="ui-field-hint error" role="alert">{pickError}</p>}
                    {foods === null || (!q && recentFirst && !picks) ? (
                        // As high as the picks, so nothing moves when they're there.
                        <div aria-busy="true" aria-label={t("Loading your foods…")} role="status"><Skeleton height={PICKS_HEIGHT} radius="var(--radius-lg)" /></div>
                    ) : (
                        <div className="food-pick-results">
                            {!q && !picker && picks && foodSuggestions && <MealOffers picks={picks} onPick={addMeal} />}

                            {recents.length > 0 && (
                                <section aria-labelledby="food-picks-heading">
                                    <h3 id="food-picks-heading" className="ui-stat-group-label food-pick-heading">
                                        {recents.some(r => r.timesAround > 0) ? t("Picks for {value}", { value: hourLabel(hour) }) : t("Recent")}
                                    </h3>
                                    <ListCard flat>
                                        {recents.map(r => (
                                            <ListCardItem key={r.food.id} leading={<span className="food-pick-icon"><FoodIcon name={r.food.name} icon={r.food.icon} /></span>} trailing={<Kcal value={nutrientsFor(r.food.per100G, r.grams).kcal} />} onClick={() => pickRecent(r)}>
<span className="food-pick-text">
                                                        <span className="food-pick-name"><FoodName name={r.food.name} brand={r.food.brand} /></span>
                                                        <span className="food-muted food-pick-amount">{isQuickFood(r.food) ? t("Quick add") : describeAmount({ ...r, foodId: r.food.id })}</span>
                                                    </span>
</ListCardItem>
                                        ))}
                                    </ListCard>
                                </section>
                            )}

                            {q && meals.length > 0 && mealSection(meals)}
                            {q && strong.length > 0 && foodSection(strong, products.length > 0 || meals.length > 0 || weak.length > 0)}

                            {bySource(products).map(group => (
                                <section key={group.source} aria-label={group.source === "Generic" ? t("Common") : t("Open Food Facts")}>
                                    <h3 className="ui-stat-group-label food-pick-heading">{group.source === "Generic" ? t("Common") : t("Open Food Facts")}</h3>
                                    <ListCard flat>
                                        {/* Products without calories after the complete ones, so the kcal column reads down. */}
                                        {[...group.items].sort((a, b) => Number(a.per100G.kcal == null) - Number(b.per100G.kcal == null)).map(p => (
                                            <ListCardItem key={p.externalId} leading={<span className="food-pick-icon"><FoodIcon name={p.name} /></span>} trailing={<Kcal value={p.per100G.kcal} />} onClick={() => pickProduct(p)}>
<span className="food-pick-text">
                                                        <span className="food-pick-name"><FoodName name={p.name} brand={p.brand} /></span>
                                                        <span className="food-muted food-pick-amount">
                                                            {p.per100G.kcal != null ? t("Per 100 g") : t("values missing")}
                                                        </span>
                                                    </span>
</ListCardItem>
                                        ))}
                                    </ListCard>
                                    {group.source === "Generic" && dataCredit(group.items) && <p className="ui-field-hint">{dataCredit(group.items)}</p>}
                                </section>
                            ))}

                            {q && weak.length > 0 && foodSection(weak, true, strong.length > 0 ? t("Also in your foods") : undefined)}

                            {!q && own.length === 0 && meals.length === 0 && foods.length === 0 && (
                                <p className="ui-field-hint food-pick-empty">{t("You have no foods yet. Search Open Food Facts, or add one with its label values.")}</p>
                            )}
                            {nothingFound && (
                                <div className="food-no-match">
                                    <p className="ui-field-hint">
                                        {typedBarcode && current && !unavailable ? t("No product with barcode {q}. Add it with its label values.", { q })
                                            : t("No food matches “{value}”.", { value: query.trim() })}
                                    </p>
                                    <div className="food-no-match-actions">
                                        <Button variant="secondary" icon={<Plus size={16} aria-hidden />} onClick={() => setStep({ kind: "new" })}>{t("Add as a new food")}</Button>
                                        {describeMeal && !picker && !typedBarcode && (
                                            <Button variant="ghost" icon={<MessageSquareText size={16} aria-hidden />}
                                                onClick={() => { setToDescribe(query.trim()); setQuery(""); setOnline(null); setTab("describe"); }}>
                                                {t("Describe it")}
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <p className="ui-field-hint" role="status">
                        {searching ? t("Searching Open Food Facts…")
                            : unavailable && products.length > 0 ? t("Open Food Facts isn't available right now. Generic foods and your own foods still work.")
                            : unavailable ? t("Online search isn't available right now. Your own foods still work.")
                            : ""}
                    </p>

                    <div className="food-new-row">
                        {!nothingFound && (
                            <Button variant="ghost" icon={<Plus size={14} aria-hidden />} onClick={() => setStep({ kind: "new" })}>{t("New food")}{q && !typedBarcode && foods?.every(f => f.name.toLowerCase() !== q) ? ` “${query.trim()}”` : ""}</Button>
                        )}
                        {!picker && (
                            <Button variant="ghost" icon={<CookingPot size={14} aria-hidden />} onClick={() => openEditor("recipes")}>{t("New recipe")}</Button>
                        )}
                    </div>
                    {/* MacroFactor: the search field at the bottom, by the thumb, with Log next to it once the plate has food. */}
                    <div className="food-pick-dock">
                        {plateError && <p className="ui-field-hint error" role="alert">{plateError}</p>}
                        <div className="food-pick-dock-row">
                        <div className="food-search">
                            <Search size={17} aria-hidden />
                            <label className="sr-only" htmlFor="food-search-input">{t("Search foods or type a barcode")}</label>
                            <input id="food-search-input" type="search" value={query} placeholder={t("Search for a food")} autoFocus
                                onChange={e => {
                                    setQuery(e.target.value);
                                    setPickError(null);
                                    // A new search shouldn't open with the last one's results.
                                    if (e.target.value.trim().length < 2) { setOnline(null); setNear(null); }
                                }} />
                            {scanning && (
                                <button type="button" className="food-scan-btn" aria-label={t("Scan")} title={t("Scan a barcode")} onClick={() => setTab("scan")}>
                                    <ScanBarcode size={19} aria-hidden />
                                </button>
                            )}
                        </div>
                            {logButton}
                        </div>
                    </div>
                </div>
            )}

            {step.kind === "pick" && tab === "describe" && (
                <div className="food-pick">
                    {plateError && <p className="ui-field-hint error" role="alert">{plateError}</p>}
                    <DescribeMeal parts={described} onParse={describe} initial={toDescribe} plated={plate.length > 0} logButton={logButton}
                        onSearch={name => { setQuery(name); setTab("foods"); }} />
                </div>
            )}

            {step.kind === "editor" && (() => {
                const { editor, id, draft } = step;
                const recipe = editor === "recipes" ? foods?.find(f => f.id === id && f.recipe) : undefined;
                const meal = editor === "meals" ? savedMeals.find(m => m.id === id) : undefined;
                const loading = <Skeleton height={PICKS_HEIGHT} />;
                if (foods === null || (editor === "meals" && !mealsLoaded)) return loading;
                if (id !== "new" && !recipe && !meal) return <p className="ui-field-hint food-pick-empty">{t("That one is gone.")}</p>;
                return (
                    <Suspense fallback={loading}>
                        <RecipeEditor key={`${editor}/${id}`} kind={editor} recipe={recipe} meal={meal} draft={draft} foods={foods} leavingRef={leavingEditor}
                            onBack={() => leave(() => toLibrary(editor))} onDone={() => void editorDone(editor)} />
                    </Suspense>
                );
            })()}

            {step.kind === "pick" && tab === "library" && (
                <div className="food-pick">
                    {/* MacroFactor's library: recipes, foods or saved meals; sorted as you like; filtered from the bottom. */}
                    <div className="food-library-bar">
                        <Segmented label={t("Show")} fill className="food-library-kinds" value={libKind} onChange={setLibKind}
                            options={[...(!picker || picker.recipes ? [{ value: "recipes" as const, label: t("Recipes") }] : []), { value: "foods" as const, label: t("Foods") }, ...(!picker ? [{ value: "meals" as const, label: t("Meals") }] : [])]} />
                        {!picker && <button type="button" className="food-round-add" aria-label={libKind === "recipes" ? t("New recipe") : libKind === "meals" ? t("New meal") : t("New food")}
                            title={libKind === "recipes" ? t("New recipe") : libKind === "meals" ? t("New meal") : t("New food")}
                            onClick={() => (libKind === "foods" ? setStep({ kind: "new" }) : openEditor(libKind))}>
                            <Plus size={20} aria-hidden />
                        </button>}
                    </div>
                    {libKind !== "meals" && (
                        <div className="food-library-head">
                            <h3 className="ui-stat-group-label food-pick-heading">{libKind === "recipes" ? t("Recipes") : t("Foods")}</h3>
                            <span className="food-library-sort">
                                <ArrowDownWideNarrow size={16} aria-hidden />
                                <Select bare aria-label={t("Sort by")} value={libSort} onChange={v => setLibSort(v as LibrarySort)}
                                    options={[{ value: "created", label: t("Created") }, { value: "modified", label: t("Modified") }, { value: "az", label: "A–Z" }, { value: "za", label: "Z–A" }]} />
                            </span>
                        </div>
                    )}
                    {foods === null ? <p className="ui-field-hint">{t("Loading your foods…")}</p> : (
                        <div className="food-pick-results">
                            {libKind === "meals"
                                ? (libMeals.length > 0 ? mealSection(libMeals) : <p className="ui-field-hint food-pick-empty">{libFilter ? t("No saved meal matches.") : t("Put foods on the plate and tap Save as meal, or save foods from the log.")}</p>)
                                : libFoods.length > 0 ? foodSection(libFoods, false)
                                : <p className="ui-field-hint food-pick-empty">{libFilter ? libKind === "recipes" ? t("No recipe matches “{query}”.", { query: libFilter.trim() }) : t("No food matches “{query}”.", { query: libFilter.trim() }) : libKind === "recipes" ? t("Your recipes show here.") : t("Foods you add or save show here.")}</p>}
                        </div>
                    )}
                    <div className="food-pick-dock">
                        <div className="food-pick-dock-row">
                            <div className="food-search">
                                <ListFilter size={17} aria-hidden />
                                <label className="sr-only" htmlFor="food-library-filter">{t("Filter the library")}</label>
                                <input id="food-library-filter" type="search" value={libFilter} placeholder={t("Filter {libKind}", { libKind })}
                                    onChange={e => setLibFilter(e.target.value)} />
                            </div>
                            {logButton}
                        </div>
                    </div>
                </div>
            )}

            {step.kind === "pick" && tab === "quick" && (
                // Keyed on the plate so the form starts empty again once its food is on the plate.
                <QuickAddForm key={plate.length} plate={plateSum} error={plateError} busy={logging}
                    onAdd={addToPlate} onLog={item => logAll(item ? [item] : [])} />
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
                    {plateError && <p className="ui-field-hint error" role="alert">{plateError}</p>}
                    <p className="food-muted food-plate-note" role="status">{plateNote}</p>
                    {mealName !== null ? (
                        // Save the plate as a meal: its name, then Save; the plate stays to log too.
                        <form className="food-save-meal" onSubmit={e => { e.preventDefault(); void saveMeal(); }}>
                            <button type="button" className="food-meal-icon" aria-label={t("Choose icon")} onClick={() => setPickingMealIcon(true)}>
                                <FoodIcon name={mealName || "meal"} icon={mealIcon} size={22} />
                            </button>
                            <label className="sr-only" htmlFor="food-meal-name">{t("Meal name")}</label>
                            <Input id="food-meal-name" type="text" value={mealName} maxLength={60} autoFocus
                                placeholder={t("e.g. Chicken rice bowl")} onChange={e => setMealName(e.target.value)} />
                            <Button variant="ghost" onClick={() => setMealName(null)}>{t("Cancel")}</Button>
                            <Button variant="primary" type="submit" disabled={!mealName.trim()}>{t("Save")}</Button>
                        </form>
                    ) : (
                        <div className="food-foot-actions">
                            {/* A meal holds your foods; a quick add has none, so then there's nothing to save. */}
                            {plate.every(i => i.food) && (
                                <Button variant="ghost" onClick={() => { setPlateNote(null); setMealName(""); }}>{t("Save as meal")}</Button>
                            )}
                            <Button variant="primary" disabled={logging} onClick={() => logAll()}>{logLabel(plate.length, plateTotals.kcal)}</Button>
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

            {step.kind === "amount" && (
                <AmountForm key={keyOf(step.food)} food={step.food} last={step.last} busy={logging} picking={!!picker}
                    plate={plateSum} error={plateError} targets={targets} date={date} day={withPlate} onBack={() => setStep({ kind: "pick" })}
                    onAdd={item => addToPlate({ ...item, product: step.product })}
                    onLog={item => (picker ? addToPlate({ ...item, product: step.product }) : logAll([{ ...item, product: step.product }]))}
                    onAddPortion={step.food.recipe ? undefined : portion => addPortion(step.food, portion, step.product)}
                    onEdit={!step.food.recipe ? () => void editFood(step.food, step.product)
                        : picker ? undefined : () => openEditor("recipes", step.food.id)} />
            )}

            {step.kind === "quick-again" && (
                <QuickAddForm key={step.item.key} initial={step.item} again plate={plateSum} error={plateError} busy={logging}
                    onAdd={addToPlate} onLog={item => logAll(item ? [item] : [])} />
            )}

            {step.kind === "quick-edit" && (
                <QuickAddForm key={step.item.key} initial={step.item} plate={plateSum} error={null} busy={logging}
                    onAdd={item => { updateOnPlate(step.item.key, item); setStep({ kind: "plate" }); }} onLog={() => {}} />
            )}
        </Overlay>
    );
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
            <Menu label={t("Matches for “{said}”", { said })} trigger={<><span>{text}</span><ChevronDown size={14} aria-hidden /></>}
                actions={matches.map((m, i) => ({
                    label: m.food.name,
                    icon: i === index ? <Check size={16} /> : <span />,
                    onSelect: () => { if (i !== index) onPick(i); },
                }))} />
        </span>
    );
}

/** What a described word matched of your own foods; tapping it offers the other foods of yours that fit. */
function OwnMatchPicker({ item, onPick }: { item: PlateItem; onPick: (food: FoodData) => void }) {
    const { said, foods } = item.others!;
    return (
        <span className="food-plate-match">
            <Menu label={t("Matches for “{said}”", { said })} trigger={<><span>{said}<InlineArrow />{item.preview.name}</span><ChevronDown size={14} aria-hidden /></>}
                actions={[item.food!, ...foods].map((f, i) => ({
                    label: f.name,
                    icon: i === 0 ? <Check size={16} /> : <span />,
                    onSelect: () => { if (i > 0) onPick(f); },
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
            {p.grams == null ? <span>{t("· Quick add")}</span> : unit.kind === "serving" ? <span>· {one(p.grams)} g</span> : null}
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
                            : item.others
                                ? <OwnMatchPicker item={item} onPick={food => onChange(swapOwn(item, food))} />
                                : <span className="food-pick-name"><FoodName name={p.name} brand={p.brand} /></span>}
                        {meta}
                    </span>
                    <label className={`food-plate-amount${invalid ? " has-error" : ""}`}>
                        <span className="sr-only">{t("Amount of {name}", { name: p.name })}{unit.kind === "serving" ? t(", in {unitName}", { unitName }) : t(", in grams")}</span>
                        <input type="text" inputMode="decimal" autoComplete="off" value={text} aria-invalid={invalid || undefined}
                            size={Math.max(1, Math.min(5, text.length))}
                            onFocus={e => e.target.select()}
                            onChange={e => {
                                const v = e.target.value.replace(/\s/g, "");
                                if (!/^\d*[.,]?\d*$/.test(v)) return;
                                setText(v);
                                const n = parseAmount(v);
                                if (n !== null && !Number.isNaN(n) && n > 0 && gramsFor(n, unit) <= 10_000) onChange({ ...foodItem(item.food!, n, unit), generic: item.generic, others: item.others, product: item.product });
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
                    <span className="food-plate-quick-edit"><Pencil size={14} aria-hidden />{" "}{t("Edit")}</span>
                </button>
            )}
            <Button variant="ghost" iconOnly icon={<X size={15} aria-hidden />} className="food-plate-remove" label={t("Take {name} off the plate", { name: p.name })} onClick={onRemove} />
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
                    <h3 id="food-nutrition-heading" className="ui-card-title">{t("Nutrition")}</h3>
                    <ScopeSwitch label={t("Show")} value={scope} onChange={setScope}
                        options={[{ value: "plate", label: t("Plate") }, { value: "day", label: t("Day") }]} />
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
                            ? t("{value} {unit} in plate", { value: show(onPlate), unit: r.unit })
                            : target != null ? `${show(withPlate)} / ${show(target)} ${r.unit}` : t("{value} {unit} today", { value: show(withPlate), unit: r.unit });
                        return (
                            <li key={r.key} className={`food-ncard ${r.cls}`}>
                                <span className="food-ncard-label">{r.label}</span>
                                <span className="food-ncard-value">{text}</span>
                                {width == null ? <span className="food-meter-none">{t("No target")}</span> : (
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
