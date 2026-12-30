import { useEffect, useMemo, useState } from "react";
import ListCard, { ListCardItem } from "../../../components/ui/ListCard.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import { FoodIcon } from "./FoodIcon.tsx";
import { KcalMark } from "./Macro.tsx";
import AddChip from "../../../components/ui/AddChip.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import { getCompletePlate, getGoesWith, type Picks } from "../api.ts";
import { hourLabel } from "../timeline.ts";
import { formatGrams, formatKcal, nutrientsFor, sumNutrients } from "../foodMath.ts";
import type {
    FoodData, GoesWithData, MealIdeaFood, MealSuggestionData, PlateOfferData, SuggestionItemData, UsualMealData,
} from "../types.ts";
import { locale, t } from "../../../i18n/index.ts";

/** "most mornings" when it's at least every other logged day, else how often. */
function howOften(meal: UsualMealData, loggedDays: number): string {
    const hour = Math.floor(meal.minute / 60);
    const usual = hour < 11 ? t("most mornings") : hour < 15 ? t("most middays") : hour < 17 ? t("most afternoons") : hour < 22 ? t("most evenings") : t("most nights");
    return meal.days * 2 >= loggedDays ? usual : t("{days} times", { days: meal.days });
}

const factorLabel = (f: number) => `${f.toLocaleString("en-GB", { maximumFractionDigits: 1 })}×`;
/** How many meals the sheet offers at most. */
const MEALS_SHOWN = 3;

/** One food of an offered meal: yours, or one from the common food data that isn't in your foods yet. */
export type OfferedFood = { food: FoodData; idea: null; grams: number } | { food: null; idea: MealIdeaFood; grams: number };
interface Offer { key: string; name: string; icon: string | null; iconName: string; note: string; items: OfferedFood[]; kcal: number; fit?: MealSuggestionData }

const offered = (items: SuggestionItemData[]) => items.filter(i => i.food || i.idea) as OfferedFood[];
const idOf = (i: OfferedFood) => i.food?.id ?? i.idea!.externalId;
/** One meal is the other with a food more or less: no use offering both. */
const alike = (a: OfferedFood[], b: OfferedFood[]) => {
    const [few, many] = a.length < b.length ? [a, b] : [b, a];
    return few.every(i => many.some(m => idOf(m) === idOf(i)));
};
const mealName = (items: OfferedFood[]) => items.map(i => i.food?.name ?? i.idea!.name).join(", ");
const kcalOf = (items: OfferedFood[]) => sumNutrients(items.map(i => nutrientsFor((i.food ?? i.idea!).per100G, i.grams))).kcal;

/** Why a suggestion is there: "Saved meal", "Recipe", "Last on 12 Dec", … */
function suggestionNote(s: MealSuggestionData): string {
    const last = s.last ? t("Last on {day}", { day: new Date(`${s.last}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" }) }) : null;
    const kind = s.kind === "saved" ? t("Saved meal") : s.kind === "recipe" ? t("Recipe") : s.kind === "idea" ? t("Idea") : null;
    return [kind, last].filter(Boolean).join(" · ") || t("Your usual");
}

/** The meals to offer: what you usually have around now, then the ones that fit what's left of today. */
function offers(picks: Picks): Offer[] {
    const usual = (picks.usual?.meals ?? []).filter(m => m.aroundNow)
        .map(m => ({ meal: m, items: m.items.map(i => ({ food: i.food, idea: null, grams: i.grams })) as OfferedFood[] }));
    const suggestions = picks.suggestions?.budget ? picks.suggestions.suggestions.map(s => ({ s, items: offered(s.items) })) : [];
    const list: Offer[] = [];
    const add = (o: Omit<Offer, "key" | "kcal" | "iconName">) => {
        if (list.length < MEALS_SHOWN && o.items.length > 0 && !list.some(l => alike(l.items, o.items)))
            list.push({ ...o, key: o.items.map(idOf).join(), kcal: kcalOf(o.items), iconName: o.items[0].food?.name ?? o.items[0].idea!.name });
    };
    const usualOffer = ({ meal, items }: (typeof usual)[number]) => add({
        name: mealName(items), icon: items[0].food?.icon ?? null, note: howOften(meal, picks.usual!.loggedDays), items,
        // The same meal at the size that fits what's left, when that's another size.
        fit: suggestions.find(({ s, items: other }) => Math.abs(s.factor - 1) >= 0.1 && other.length === items.length && alike(other, items))?.s,
    });
    usual.slice(0, 1).forEach(usualOffer);
    for (const { s, items } of suggestions) {
        const named = s.kind === "saved" || s.kind === "recipe";
        add({ name: named ? s.title : mealName(items), icon: items[0].food?.icon ?? null, note: suggestionNote(s), items });
    }
    // Without targets nothing is left to fit: your other habits around this hour.
    usual.slice(1).forEach(usualOffer);
    return list;
}

/**
 * The meals add food offers before you type, one row each: your usual one around this hour (#180), then saved meals,
 * recipes and meals you had lately at the size that fits what's left today (#181, #183). A usual meal that would fit
 * better at another size has two size chips. The picks under it list single foods.
 */
export function MealOffers({ picks, onPick }: { picks: Picks; onPick: (items: OfferedFood[]) => void }) {
    const list = useMemo(() => offers(picks), [picks]);
    /** The rows set to the size that fits what's left. */
    const [fitting, setFitting] = useState<ReadonlySet<string>>(new Set());
    if (list.length === 0) return null;
    return (
        <section aria-labelledby="food-usual-heading">
            <h3 id="food-usual-heading" className="ui-stat-group-label food-pick-heading">{t("Meals for {value}", { value: hourLabel(picks.hour) })}</h3>
            <ListCard flat>
                {list.map(o => {
                    const fit = o.fit && fitting.has(o.key) ? o.fit : null;
                    return (
                        <ListCardItem key={o.key} className="food-usual"
                            leading={<span className="food-pick-icon"><FoodIcon name={o.iconName} icon={o.icon} /></span>}
                            trailing={<span className="food-pick-kcal"><b className="ui-label">{formatKcal(fit ? fit.totals.kcal : o.kcal)}</b><KcalMark /></span>}>
                            <span className="food-pick-text">
                                <button type="button" className="food-usual-add" onClick={() => onPick(fit ? offered(fit.items) : o.items)}>
                                    <span className="food-pick-name">{o.name}</span>
                                </button>
                                <span className="food-usual-meta">
                                    <span className="food-muted food-pick-amount">{o.note}</span>
                                    {o.fit && (
                                        <Segmented label={t("Size")} size="sm" className="food-usual-sizes" value={fit ? "fit" : "usual"}
                                            onChange={v => setFitting(set => { const next = new Set(set); if (v === "fit") next.add(o.key); else next.delete(o.key); return next; })}
                                            options={[{ value: "usual", label: "1×" }, { value: "fit", label: t("{value} fits", { value: factorLabel(o.fit.factor) }) }]} />
                                    )}
                                </span>
                            </span>
                        </ListCardItem>
                    );
                })}
            </ListCard>
        </section>
    );
}

/** Under the plate: what usually goes with it (#180) and what would round it off (#182). */
export function PlateExtras({ date, at, plate, onAdd }: {
    date: string;
    at: Date;
    plate: { foodId: string | null; grams: number }[];
    onAdd: (food: FoodData, grams: number) => void;
}) {
    const on = usePreferences().preferences.feedback.foodSuggestions;
    const [goes, setGoes] = useState<GoesWithData[]>([]);
    const [offers, setOffers] = useState<PlateOfferData[]>([]);
    const time = at.getTime();
    const key = plate.map(p => `${p.foodId ?? ""}:${p.grams}`).join();

    useEffect(() => {
        if (!on) return;
        let live = true;
        const foods = key.split(",").map(item => item.split(":"));
        const items = foods.filter(([id, grams]) => id && Number(grams) > 0).map(([foodId, grams]) => ({ foodId, grams: Number(grams) }));
        const none = () => Promise.resolve([]);
        (items.length ? getGoesWith(items.map(i => i.foodId), localToday()) : none())
            .then(r => { if (live) setGoes(r); }).catch(() => { if (live) setGoes([]); });
        // A quick add on the plate has no food to send, so the gap would be wrong: offer nothing then.
        (items.length && items.length === foods.length ? getCompletePlate(date, new Date(time), items) : none())
            .then(r => { if (live) setOffers(r); }).catch(() => { if (live) setOffers([]); });
        return () => { live = false; };
    }, [on, date, time, key]);

    if (!on) return null;
    return (
        <>
            {goes.length > 0 && (
                <section aria-label={t("Often eaten with this")}>
                    <h3 className="ui-stat-group-label food-pick-heading">{t("Often with {with}", { with: goes[0].with })}</h3>
                    <div className="food-offer-chips">
                        {goes.map(g => (
                            <AddChip key={g.food.id} detail={t("{value} g · {times} of {of} times", { value: formatGrams(g.grams), times: g.times, of: g.of })} onClick={() => onAdd(g.food, g.grams)}>
                                {g.food.name}
                            </AddChip>
                        ))}
                    </div>
                </section>
            )}
            {offers.length > 0 && (
                <section aria-label={t("To round it off")}>
                    <h3 className="ui-stat-group-label food-pick-heading">{t("To round it off")}</h3>
                    <div className="food-offer-chips">
                        {offers.map(o => (
                            <AddChip key={o.food.id} detail={`${formatGrams(o.grams)} g · +${o.amount} ${o.macro === "kcal" ? "kcal" : `g ${o.macro}`}`} onClick={() => onAdd(o.food, o.grams)}>
                                {o.food.name}
                            </AddChip>
                        ))}
                    </div>
                </section>
            )}
        </>
    );
}
