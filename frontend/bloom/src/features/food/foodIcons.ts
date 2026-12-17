import { useEffect, useState } from "react";
import { getFoods } from "./api.ts";
import {t} from "../../i18n/index.ts";

/**
 * The pictures a food can have, grouped like MacroFactor's icon picker. Colour emoji: every device draws them, they
 * need no image files, and one is stored per food as plain text.
 */
export const ICON_GROUPS: { name: string; icons: string[] }[] = [
    { name: t("Baked goods"), icons: ["🍞", "🥖", "🥐", "🥯", "🥨", "🫓", "🧇", "🥞", "🍰", "🎂", "🧁", "🥧", "🍪", "🍩"] },
    { name: "Meats", icons: ["🍗", "🍖", "🥩", "🥓", "🌭", "🍔", "🥙", "🌯", "🌮", "🥪", "🍢"] },
    { name: "Seafood", icons: ["🐟", "🍣", "🍤", "🦐", "🦞", "🦀", "🦑", "🐙", "🦪"] },
    { name: "Vegetables", icons: ["🥦", "🥕", "🥬", "🥒", "🌽", "🍅", "🫑", "🌶️", "🥔", "🍠", "🧅", "🧄", "🍄", "🫛", "🥑", "🍆", "🥗"] },
    { name: "Fruit", icons: ["🍎", "🍏", "🍐", "🍊", "🍋", "🍌", "🍉", "🍇", "🍓", "🫐", "🍒", "🍑", "🥭", "🍍", "🥝", "🥥"] },
    { name: t("Dairy & eggs"), icons: ["🥛", "🧀", "🥚", "🍳", "🧈", "🍦", "🍨"] },
    { name: t("Grains & pasta"), icons: ["🍚", "🍝", "🍜", "🥣", "🌾", "🍕", "🍟", "🥟", "🫘", "🥜", "🌰"] },
    { name: "Sweets", icons: ["🍫", "🍬", "🍭", "🍿", "🍯", "🍮", "🍧"] },
    { name: "Drinks", icons: ["☕", "🍵", "🧃", "🥤", "🧋", "🍺", "🍷", "🥂", "🍸", "🍹", "🧉", "💧"] },
    { name: "Meals", icons: ["🍲", "🍛", "🥘", "🫕", "🍱", "🥡", "🍽️", "🧂", "🫙"] },
];

/**
 * A picture for a food without one, from words in its name (English and Dutch). Dishes come first, so "chicken soup" is
 * a soup. A word matches at the start of a word, so compounds work ("kipfilet") and "rijst" isn't ice cream ("ijs").
 */
const RULES: [string, string[]][] = [
    ["🍕", ["pizza"]],
    ["🍲", ["soup", "soep", "stew", "chili"]],
    ["🍛", ["curry"]],
    ["🥗", ["salad", "salade"]],
    ["🍔", ["burger", "hamburger"]],
    ["🥪", ["sandwich", "broodje", "tosti", "club"]],
    ["🌯", ["wrap", "burrito", "durum", "kebab"]],
    ["🍟", ["fries", "friet", "frit"]],
    ["🍝", ["pasta", "penne", "spaghetti", "macaroni", "lasagne", "lasagna", "tagliatelle", "bolognese"]],
    ["🍜", ["noodle", "ramen", "noedel"]],
    ["🍚", ["rice", "rijst", "risotto"]],
    ["🍿", ["popcorn"]],
    ["🍩", ["donut", "doughnut"]],
    ["🧇", ["wafel", "waffle"]],
    ["🥞", ["pancake", "pannenkoek"]],
    ["🍰", ["cake", "taart", "pie", "brownie", "tiramisu"]],
    ["🧁", ["muffin", "cupcake"]],
    ["🍪", ["cookie", "koek", "biscuit", "speculoos", "cracker"]],
    ["🍦", ["ice cream", "ijs", "gelato", "sorbet"]],
    ["🍫", ["choc", "praline", "bar "]],
    ["🍬", ["candy", "snoep", "gummy"]],
    ["☕", ["coffee", "koffie", "espresso", "latte", "cappuccino"]],
    ["🍵", ["tea", "thee"]],
    ["🍺", ["beer", "bier", "pils"]],
    ["🍷", ["wine", "wijn"]],
    ["🥤", ["cola", "soda", "frisdrank", "fanta", "sprite", "limonade", "lemonade", "energy drink"]],
    ["🧃", ["juice", "sap", "smoothie"]],
    ["🧀", ["cheese", "kaas", "gouda", "brie", "mozzarella", "feta", "emmental", "cheddar", "parmezaan", "parmesan"]],
    ["🥛", ["milk", "melk", "yoghurt", "yogurt", "skyr", "skur", "kwark", "quark", "kefir", "vla", "pudding", "protein shake"]],
    ["🧈", ["butter", "boter"]],
    ["🍳", ["omelet", "scrambled", "roerei", "spiegelei"]],
    ["🥚", ["egg", "ei ", "eie"]],
    ["🍗", ["chicken", "kip", "poulet", "turkey", "kalkoen", "duck", "eend"]],
    ["🥓", ["bacon", "spek"]],
    ["🌭", ["sausage", "worst", "hotdog", "hot dog", "frank"]],
    ["🍖", ["ham", "salami", "chorizo", "pork", "varken", "filet de saxe", "serrano", "prosciutto"]],
    ["🥩", ["beef", "rund", "steak", "gehakt", "mince", "lamb", "lam", "meat", "vlees", "biefstuk"]],
    ["🦐", ["shrimp", "garna", "prawn", "scampi"]],
    ["🍣", ["sushi", "salmon", "zalm"]],
    ["🐟", ["fish", "vis", "tuna", "tonijn", "cod", "kabeljauw", "makreel", "mackerel", "haring", "sardine"]],
    ["🫘", ["bean", "boon", "bonen", "lentil", "linze", "chickpea", "kikkererwt", "hummus", "tofu", "tempeh"]],
    ["🥜", ["peanut", "pinda"]],
    ["🌰", ["nut", "noot", "noten", "almond", "amandel", "cashew", "walnut", "hazelnoot", "seed", "zaad", "zaden"]],
    ["🥐", ["croissant", "koffiekoek"]],
    ["🥯", ["bagel"]],
    ["🥖", ["baguette", "stokbrood"]],
    ["🍞", ["bread", "brood", "toast", "pistolet", "roll", "boterham"]],
    ["🥣", ["oat", "haver", "granola", "muesli", "cereal", "porridge", "pap"]],
    ["🌾", ["quinoa", "couscous", "bulgur", "flour", "bloem", "wheat", "tarwe"]],
    ["🥔", ["potato", "aardappel", "puree"]],
    ["🍌", ["banana", "banaan"]],
    ["🍇", ["grape", "druif", "druiven", "raisin", "rozijn"]],
    ["🍊", ["orange", "sinaas", "mandarin", "clementine"]],
    ["🍋", ["lemon", "citroen", "lime", "limoen"]],
    ["🍓", ["strawberr", "aardbei"]],
    ["🫐", ["blueberr", "blauwe bes", "bosbes"]],
    ["🍒", ["cherr", "kers", "berr", "bes", "framboos", "frambozen"]],
    ["🍎", ["apple", "appel"]],
    ["🍐", ["pear", "peer"]],
    ["🥭", ["mango"]],
    ["🍍", ["pineapple", "ananas"]],
    ["🥝", ["kiwi"]],
    ["🍑", ["peach", "perzik", "nectarine", "apricot", "abrikoos"]],
    ["🍉", ["melon", "meloen"]],
    ["🥑", ["avocado", "guacamole"]],
    ["🥦", ["broccoli", "spinach", "spinazie", "kale", "boerenkool", "sprout", "spruit"]],
    ["🥬", ["lettuce", "sla", "rucola", "cabbage", "kool"]],
    ["🥒", ["cucumber", "komkommer", "courgette", "zucchini", "pickle", "augurk"]],
    ["🍅", ["tomato", "tomaat", "ketchup"]],
    ["🫑", ["paprika", "pepper"]],
    ["🌽", ["corn", "mais", "maïs"]],
    ["🍄", ["mushroom", "champignon"]],
    ["🧅", ["onion", "ui ", "uien"]],
    ["🥕", ["carrot", "wortel", "vegetable", "groente"]],
    ["🍯", ["honey", "honing", "jam", "confituur", "syrup", "siroop"]],
    ["🧂", ["sauce", "saus", "mustard", "mosterd", "moutarde", "mayo", "dressing", "spice", "kruiden", "salt", "zout"]],
    ["💧", ["water"]],
];

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERNS = RULES.map(([icon, words]) => [icon, new RegExp(`[^a-zà-ÿ](?:${words.map(escape).join("|")})`)] as const);

/** The picture a food gets: the one chosen for it, else one guessed from its name, else none (the fork and knife). */
export function iconFor(name: string, chosen?: string | null): string | null {
    if (chosen) return chosen;
    const text = ` ${name.toLowerCase()} `;
    return PATTERNS.find(([, re]) => re.test(text))?.[0] ?? null;
}

/** The icon chosen for each of your foods, by id, so the log can show it next to what was logged from that food. */
export function useFoodIcons(): ReadonlyMap<string, string> {
    const [icons, setIcons] = useState<ReadonlyMap<string, string>>(new Map());
    useEffect(() => {
        let live = true;
        getFoods()
            .then(list => { if (live) setIcons(new Map(list.filter(f => f.icon).map(f => [f.id, f.icon as string]))); })
            .catch(() => { /* no list, no chosen icons: the names still give one */ });
        return () => { live = false; };
    }, []);
    return icons;
}
