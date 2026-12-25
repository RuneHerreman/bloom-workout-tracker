import { useEffect, useState } from "react";
import ListCard, { ListCardItem } from "../../../components/ui/ListCard.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import { FoodIcon } from "./FoodIcon.tsx";
import { KcalMark } from "./Macro.tsx";
import AddChip from "../../../components/ui/AddChip.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import { getCompletePlate, getGoesWith, getSuggestions, getUsualMeals } from "../api.ts";
import { formatGrams, formatKcal, nutrientsFor, sumNutrients } from "../foodMath.ts";
import type {
    FoodData, GetUsualMealsOutput, GoesWithData, PlateOfferData, SuggestNextMealOutput, UsualMealData,
} from "../types.ts";
import {t} from "../../../i18n/index.ts";

type Picked = { food: FoodData; grams: number }[];

const names = (items: Picked) => items.map(i => i.food.name).join(", ");

/** "most mornings" when it's at least every other logged day, else how often. */
function howOften(meal: UsualMealData, loggedDays: number): string {
    const hour = Math.floor(meal.minute / 60);
    const usual = hour < 11 ? t("most mornings") : hour < 15 ? t("most middays") : hour < 17 ? t("most afternoons") : hour < 22 ? t("most evenings") : t("most nights");
    return meal.days * 2 >= loggedDays ? usual : t("{days} times", { days: meal.days });
}

const sameFoods = (a: string[], b: string[]) => a.length === b.length && a.every(id => b.includes(id));
const factorLabel = (f: number) => `${f.toLocaleString("en-GB", { maximumFractionDigits: 1 })}×`;

/**
 * Add food's one suggestion before you type: the meal you usually eat around this hour (#180), as one card. On today,
 * when that meal scaled up or down fits what's left (#181), size chips in the row pick that size. (Save a meal from the log:
 * Select, then Copy or save.)
 * The picks under it list the foods one by one, so nothing else repeats them.
 */
export function MealOffers({ date, at, onPick }: {
    date: string;
    at: Date;
    onPick: (items: Picked) => void;
}) {
    const on = usePreferences().preferences.feedback.foodSuggestions;
    const [fits, setFits] = useState<SuggestNextMealOutput | null>(null);
    const [usual, setUsual] = useState<GetUsualMealsOutput | null>(null);
    /** The size picked in the row: the usual one, or the one that fits what's left. */
    const [fitting, setFitting] = useState(false);
    const time = at.getTime();
    // What's left only means something today; a past day just gets its usual meal.
    const today = date === localToday();

    useEffect(() => {
        if (!on) return;
        let live = true;
        const when = new Date(time);
        // Both are extras: offline or failing, the card just isn't there.
        if (today) getSuggestions(date, when).then(r => { if (live) setFits(r); }).catch(() => { if (live) setFits(null); });
        getUsualMeals(when).then(r => { if (live) setUsual(r); }).catch(() => { if (live) setUsual(null); });
        return () => { live = false; };
    }, [on, date, time, today]);

    const meal = usual?.meals.find(m => m.aroundNow) ?? null;
    if (!on || !meal) return null;

    const ids = meal.items.map(i => i.food.id);
    const kcal = sumNutrients(meal.items.map(i => nutrientsFor(i.food.per100G, i.grams))).kcal;
    const scaled = today && fits?.budget ? fits.suggestions.find(s => s.kind === "usual" && Math.abs(s.factor - 1) >= 0.1
        && sameFoods(ids, s.items.map(i => i.food?.id ?? ""))) ?? null : null;

    const icon = <span className="food-pick-icon"><FoodIcon name={meal.items[0].food.name} icon={meal.items[0].food.icon} /></span>;
    const kcalCell = (value: number) => <span className="food-pick-kcal"><b className="ui-label">{formatKcal(value)}</b><KcalMark /></span>;
    const fit = scaled && fitting;
    const pick = () => onPick(fit ? scaled.items.filter(i => i.food).map(i => ({ food: i.food!, grams: i.grams })) : meal.items);
    return (
        <section aria-labelledby="food-usual-heading">
            <h3 id="food-usual-heading" className="ui-stat-group-label food-pick-heading">{t("Your usual")}</h3>
            {/* One row like the picks under it. Today, when the meal at another size fits what's left, two size chips
                (Carbon's one-tap amounts) pick the size; the kcal follows, and tapping the row adds it at that size. */}
            <ListCard flat>
                <ListCardItem leading={icon} trailing={kcalCell(fit ? scaled.totals.kcal : kcal)} className="food-usual">
                    <span className="food-pick-text">
                        <button type="button" className="food-usual-add" onClick={pick}>
                            <span className="food-pick-name">{names(meal.items)}</span>
                        </button>
                        <span className="food-usual-meta">
                            <span className="food-muted food-pick-amount">{howOften(meal, usual!.loggedDays)}</span>
                            {scaled && (
                                <Segmented label={t("Size")} size="sm" className="food-usual-sizes" value={fitting ? "fit" : "usual"}
                                    onChange={v => setFitting(v === "fit")}
                                    options={[{ value: "usual", label: "1×" }, { value: "fit", label: t("{value} fits", { value: factorLabel(scaled.factor) }) }]} />
                            )}
                        </span>
                    </span>
                </ListCardItem>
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
