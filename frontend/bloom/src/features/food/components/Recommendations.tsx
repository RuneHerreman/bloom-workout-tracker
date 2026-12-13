import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import Card from "../../../components/ui/Card.tsx";
import Button from "../../../components/ui/Button.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import { createSavedMeal, getCompletePlate, getGoesWith, getSuggestions, getUsualMeals, saveDatabaseFood } from "../api.ts";
import { formatGrams, formatKcal, nutrientsFor, sumNutrients } from "../foodMath.ts";
import type {
    FoodData, GetUsualMealsOutput, GoesWithData, MealSuggestionData, NutrientsData, PlateOfferData, SavedMealData,
    SuggestNextMealOutput, UsualMealData,
} from "../types.ts";

type Picked = { food: FoodData; grams: number }[];

const names = (items: Picked) => items.map(i => i.food.name).join(", ");

/** "most mornings" when it's at least every other logged day, else how often. */
function howOften(meal: UsualMealData, loggedDays: number): string {
    const hour = Math.floor(meal.minute / 60);
    const part = hour < 11 ? "mornings" : hour < 15 ? "middays" : hour < 17 ? "afternoons" : hour < 22 ? "evenings" : "nights";
    return meal.days * 2 >= loggedDays ? `most ${part}` : `${meal.days} times`;
}

const MACRO_BARS = [["proteinG", "protein", "Protein"], ["carbsG", "carbs", "Carbs"], ["fatG", "fat", "Fat"]] as const;

/** The meal's macros against what the next meal can hold. */
function MacroBars({ totals, budget }: { totals: NutrientsData; budget: NutrientsData }) {
    return (
        <span className="food-offer-macros">
            {MACRO_BARS.map(([key, cls, label]) => (
                <span key={key} className={cls}>
                    <span className="food-muted">{label} {formatGrams(totals[key])}</span>
                    <span className="food-meter" aria-hidden>
                        <span className="food-meter-fill" style={{ width: `${budget[key] > 0 ? Math.min(100, (totals[key] / budget[key]) * 100) : 100}%` }} />
                    </span>
                </span>
            ))}
        </span>
    );
}

/** Add food's two rows: meals that fit what's left (#181, #183) and the meals you keep repeating (#180). */
export function MealOffers({ date, at, onPick, onSaved }: {
    date: string;
    at: Date;
    onPick: (items: Picked) => void;
    onSaved: (meal: SavedMealData) => void;
}) {
    const on = usePreferences().preferences.feedback.foodSuggestions;
    const [fits, setFits] = useState<SuggestNextMealOutput | null>(null);
    const [usual, setUsual] = useState<GetUsualMealsOutput | null>(null);
    const [saved, setSaved] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const time = at.getTime();

    useEffect(() => {
        if (!on) return;
        let live = true;
        const when = new Date(time);
        // Both are extras: offline or failing, the rows just aren't there.
        getSuggestions(date, when).then(r => { if (live) setFits(r); }).catch(() => { if (live) setFits(null); });
        getUsualMeals(when).then(r => { if (live) setUsual(r); }).catch(() => { if (live) setUsual(null); });
        return () => { live = false; };
    }, [on, date, time]);

    if (!on) return null;

    /** A meal idea's foods become your own (generic) foods first; saving one twice reuses the copy. */
    async function pickSuggestion(s: MealSuggestionData) {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
            const items: Picked = [];
            for (const i of s.items) {
                const food = i.food ?? await saveDatabaseFood({
                    externalId: i.idea!.externalId, source: "Generic", name: i.idea!.name, brand: null, per100G: i.idea!.per100G,
                });
                items.push({ food, grams: i.grams });
            }
            onPick(items);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't add that meal, try again.");
        } finally {
            setBusy(false);
        }
    }

    async function save(meal: UsualMealData, key: string) {
        setError(null);
        try {
            onSaved(await createSavedMeal({
                name: names(meal.items).slice(0, 60), date: localToday(),
                foods: meal.items.map(i => ({ foodId: i.food.id, grams: i.grams })),
            }));
            setSaved(list => [...list, key]);
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save that meal, try again.");
        }
    }

    return (
        <>
            {error && <p className="food-error" role="alert">{error}</p>}
            {fits?.budget && fits.suggestions.length > 0 && (
                <section aria-labelledby="food-fits-heading">
                    <h3 id="food-fits-heading" className="food-pick-heading">Fits what's left</h3>
                    <ul className="food-offer-row">
                        {fits.suggestions.map(s => (
                            <li key={s.reason + s.items.map(i => i.food?.id ?? i.idea?.externalId).join()} className="food-offer">
                                <Card as="button" type="button" className="food-offer-card" padding="0.75rem" disabled={busy} onClick={() => pickSuggestion(s)}>
                                    <span>{s.reason}</span>
                                    <span className="food-muted">{s.items.map(i => `${i.food?.name ?? i.idea?.name} ${formatGrams(i.grams)} g`).join(", ")}</span>
                                    <MacroBars totals={s.totals} budget={fits.budget!} />
                                </Card>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            {usual && usual.meals.length > 0 && (
                <section aria-labelledby="food-usual-heading">
                    <h3 id="food-usual-heading" className="food-pick-heading">Your usual</h3>
                    <ul className="food-offer-row">
                        {usual.meals.map(m => {
                            const key = m.items.map(i => i.food.id).join();
                            const kcal = sumNutrients(m.items.map(i => nutrientsFor(i.food.per100G, i.grams))).kcal;
                            return (
                                <li key={key} className="food-offer">
                                    <Card as="button" type="button" className="food-offer-card" padding="0.75rem" onClick={() => onPick(m.items)}>
                                        <span>{names(m.items)}</span>
                                        <span className="food-muted">{formatKcal(kcal)} kcal · {howOften(m, usual.loggedDays)}</span>
                                    </Card>
                                    <Button variant="link" size="sm" disabled={saved.includes(key)} onClick={() => save(m, key)}>
                                        {saved.includes(key) ? "Saved" : "Save as meal"}
                                    </Button>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
        </>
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
                <section aria-label="Often eaten with this">
                    <h3 className="food-pick-heading">Often with {goes[0].with}</h3>
                    <div className="food-offer-chips">
                        {goes.map(g => (
                            <Button key={g.food.id} variant="soft" size="sm" onClick={() => onAdd(g.food, g.grams)}>
                                <Plus size={14} aria-hidden /> {g.food.name} {formatGrams(g.grams)} g · {g.times} of {g.of} times
                            </Button>
                        ))}
                    </div>
                </section>
            )}
            {offers.length > 0 && (
                <section aria-label="To round it off">
                    <h3 className="food-pick-heading">To round it off</h3>
                    <div className="food-offer-chips">
                        {offers.map(o => (
                            <Button key={o.food.id} variant="soft" size="sm" onClick={() => onAdd(o.food, o.grams)}>
                                <Plus size={14} aria-hidden /> {o.food.name} {formatGrams(o.grams)} g · +{o.amount} {o.macro === "kcal" ? "kcal" : `g ${o.macro}`}
                            </Button>
                        ))}
                    </div>
                </section>
            )}
        </>
    );
}
