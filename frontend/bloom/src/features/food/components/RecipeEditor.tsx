import { useEffect, useState, type FormEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, FileInput, Plus } from "../../../components/icons/index.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import UnsavedChangesDialog from "../../../components/general/UnsavedChangesDialog.tsx";
import Button from "../../../components/ui/Button.tsx";
import Field, { FieldGrid } from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import ReorderList from "../../../components/ui/ReorderList.tsx";
import Select from "../../../components/ui/Select.tsx";
import Textarea from "../../../components/ui/Textarea.tsx";
import { t } from "../../../i18n/index.ts";
import { localToday } from "../../body/api.ts";
import type { FoodData, SavedMealData } from "../types.ts";
import { createRecipe, createSavedMeal, deleteFood, deleteSavedMeal, updateRecipe, updateSavedMeal } from "../api.ts";
import { formatKcal, parseAmount, recipePer100G, sumNutrients } from "../foodMath.ts";
import { foodRow, mealLine, mealRows, recipeRows, rowAmount, rowGrams, rowKey, rowNutrients, rowsValid, type EditorRow } from "../editorRows.ts";
import { iconFor } from "../foodIcons.ts";
import { saveRowFoods, type RecipeDraft } from "../recipeDraft.ts";
import { pickRecipeFile, readRecipeFile } from "../recipeShare.ts";
import AddFoodDialog from "./AddFoodDialog.tsx";
import { FoodIcon } from "./FoodIcon.tsx";
import { IconPicker } from "./FoodForm.tsx";
import NutrientBreakdown from "./NutrientBreakdown.tsx";
import NutrientLine from "./NutrientLine.tsx";

export type EditorKind = "recipes" | "meals";
interface Step { key: string; text: string }

const MAX_INGREDIENTS = 50;
const MAX_MEAL_ITEMS = 30;
const MAX_STEPS = 30;

const failure = (err: unknown, fallback: string) => (err as { error?: string })?.error ?? fallback;
const round1 = (n: number) => Math.round(n * 10) / 10;

interface RecipeEditorProps {
    kind: EditorKind;
    recipe?: FoodData;
    meal?: SavedMealData;
    /** From a file someone shared: filled in, not saved. */
    draft?: RecipeDraft;
    foods: readonly FoodData[];
    /** Set while it's open: how the popup leaves the editor, so changes aren't lost without asking. */
    leavingRef: RefObject<((go: () => void) => void) | null>;
    onBack: () => void;
    /** Saved or deleted. */
    onDone: () => void;
}

/** A step of the add sheet: the one editor for a recipe and a meal. A recipe also has steps, a cooked weight and servings. */
function RecipeEditor({ kind, recipe, meal, draft, foods, leavingRef, onBack, onDone }: RecipeEditorProps) {
    const isRecipe = kind === "recipes";
    const existing = isRecipe ? recipe : meal;
    const given = isRecipe && !existing ? draft : undefined;
    const [name, setName] = useState(existing?.name ?? given?.name ?? "");
    const [icon, setIcon] = useState<string | null>(existing?.icon ?? given?.icon ?? null);
    const [description, setDescription] = useState((isRecipe ? recipe?.recipe?.description : meal?.description) ?? given?.description ?? "");
    const [rows, setRows] = useState<EditorRow[]>(() => (recipe ? recipeRows(recipe, foods) : meal ? mealRows(meal, foods) : given?.rows ?? []));
    const [steps, setSteps] = useState<Step[]>(() => (recipe?.recipe?.steps ?? given?.steps ?? []).map(text => ({ key: rowKey(), text })));
    const [cooked, setCooked] = useState(String(recipe?.recipe?.cookedGrams ?? given?.cookedGrams ?? ""));
    const [servings, setServings] = useState(String(recipe?.recipe?.servings ?? given?.servings ?? ""));
    const [picking, setPicking] = useState(false);
    const [pickingIcon, setPickingIcon] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    const title = isRecipe ? (existing ? t("Edit recipe") : t("New recipe")) : (existing ? t("Edit meal") : t("New meal"));
    const totals = sumNutrients(rows.map(rowNutrients));
    const rawGrams = rows.reduce((sum, r) => sum + (rowGrams(r) ?? 0), 0);
    const cookedGrams = parseAmount(cooked);
    const servingCount = parseAmount(servings);
    const total = cookedGrams && !Number.isNaN(cookedGrams) && cookedGrams > 0 ? cookedGrams : rawGrams;
    const per100G = isRecipe && rows.length > 0 && rowsValid(rows) && total > 0
        ? recipePer100G(rows.map(r => ({ per100G: r.per100G!, grams: rowGrams(r)! })), total)
        : null;
    const perServing = per100G && servingCount && Number.isInteger(servingCount) && servingCount > 0 ? total / servingCount : null;
    const room = rows.length < (isRecipe ? MAX_INGREDIENTS : MAX_MEAL_ITEMS);

    /** An imported recipe in place of what's here, to check and save. */
    function fillIn(draft: RecipeDraft) {
        setName(draft.name);
        setIcon(draft.icon);
        setDescription(draft.description);
        setRows(draft.rows);
        setSteps(draft.steps.map(text => ({ key: rowKey(), text })));
        setCooked(draft.cookedGrams == null ? "" : String(draft.cookedGrams));
        setServings(draft.servings == null ? "" : String(draft.servings));
        setError(null);
    }

    async function importFile() {
        const file = await pickRecipeFile();
        if (!file) return;
        try { fillIn(await readRecipeFile(file)); } catch (e) { setError((e as Error).message); }
    }

    const change = (key: string, patch: Partial<EditorRow>) => setRows(list => list.map(r => (r.key === key ? { ...r, ...patch } : r)));
    const ordered = <T extends { key: string }>(list: T[], keys: string[]) => keys.map(k => list.find(x => x.key === k)!);

    const now = JSON.stringify([name, icon, description, rows.map(x => [x.name, x.quantity, x.unit]), steps.map(x => x.text), cooked, servings]);
    const [start] = useState(now);
    const changed = now !== start || !!given;
    /** Where to go once the question about unsaved changes is answered. */
    const [asking, setAsking] = useState<{ go: () => void } | null>(null);
    useEffect(() => {
        leavingRef.current = go => { if (changed) setAsking({ go }); else go(); };
        return () => { leavingRef.current = null; };
    }, [changed, leavingRef]);

    /** What stops saving, if anything; the server checks the same again. */
    function problem(): string | null {
        if (!name.trim()) return isRecipe ? t("Give the recipe a name.") : t("Give the meal a name.");
        if (rows.length === 0) return t("Add at least one food.");
        if (!rowsValid(rows)) return t("Each food needs an amount.");
        if (!isRecipe) return null;
        if (cooked.trim() && (cookedGrams === null || Number.isNaN(cookedGrams) || cookedGrams <= 0))
            return t("The cooked weight must be a number of grams, or left empty.");
        if (servings.trim() && (servingCount === null || !Number.isInteger(servingCount) || servingCount < 1 || servingCount > 100))
            return t("Servings is a whole number from 1 to 100, or left empty.");
        if (per100G && (per100G.kcal > 900 || per100G.proteinG + per100G.carbsG + per100G.fatG > 105))
            return t("With that cooked weight 100 g would hold more than 900 kcal or 100 g of macros. Check the cooked weight.");
        return null;
    }

    async function save(e?: FormEvent) {
        e?.preventDefault();
        if (saving) return;
        const wrong = problem();
        setError(wrong);
        if (wrong) return;
        setSaving(true);
        const common = { name: name.trim(), icon, description: description.trim() || null };
        try {
            if (isRecipe) {
                const body = {
                    ...common, ingredients: (await saveRowFoods(rows, setRows)).map(rowAmount), steps: steps.map(s => s.text.trim()).filter(Boolean),
                    cookedGrams: cooked.trim() ? cookedGrams : null, servings: servings.trim() ? servingCount : null,
                };
                await (recipe ? updateRecipe(recipe.id, body) : createRecipe(body));
            } else if (meal) {
                await updateSavedMeal(meal.id, { ...common, items: rows.map(mealLine) });
            } else {
                await createSavedMeal({ ...common, date: localToday(), foods: rows.map(rowAmount) });
            }
            onDone();
        } catch (err) {
            setError(failure(err, t("Couldn't save, try again.")));
            setSaving(false);
        }
    }

    async function remove() {
        if (saving) return;
        if (!confirmDelete) { setConfirmDelete(true); return; }
        setSaving(true);
        try {
            await (isRecipe ? deleteFood(recipe!.id) : deleteSavedMeal(meal!.id));
            onDone();
        } catch (err) {
            setError(failure(err, t("Couldn't delete, try again.")));
            setSaving(false);
        }
    }

    return (
        <>
            <div className="food-step-title">
                <Button variant="ghost" iconOnly icon={<ChevronLeft size={20} aria-hidden />} label={t("Back")} onClick={onBack} />
                <p className="food-step-name">{title}</p>
                {isRecipe && !existing && <Button variant="soft" icon={<FileInput size={16} aria-hidden />} onClick={() => void importFile()}>{t("Import")}</Button>}
            </div>
            <form className="food-form food-sheet-form food-editor" onSubmit={save} noValidate>
                <section className="food-editor-card" aria-label={t("Details")}>
                    <div className="food-editor-name">
                        <Button variant="soft" iconOnly label={t("Choose icon")} icon={<FoodIcon name={name || "meal"} icon={icon} size={22} />}
                            onClick={() => setPickingIcon(true)} />
                        <Field label={t("Name")}>
                            <Input type="text" value={name} maxLength={isRecipe ? 120 : 60} onChange={e => setName(e.target.value)}
                                placeholder={isRecipe ? t("Bolognese") : t("Chicken rice bowl")} autoFocus={!existing} />
                        </Field>
                    </div>
                    <Field label={t("Description")}>
                        <Textarea rows={2} value={description} maxLength={1000} onChange={e => setDescription(e.target.value)} />
                    </Field>
                </section>

                <section className="food-editor-card" aria-labelledby="food-editor-foods">
                    <h2 id="food-editor-foods" className="ui-card-title">{t("Foods")}</h2>
                    {rows.length > 0 && (
                        <ReorderList label={t("Foods")} onReorder={order => setRows(list => ordered(list, order))}
                            onRemove={key => setRows(list => list.filter(r => r.key !== key))}
                            items={rows.map(r => ({
                                key: r.key, name: r.name,
                                label: <FoodRow row={r} onChange={patch => change(r.key, patch)} />,
                            }))} />
                    )}
                    {room && (
                        <div className="food-editor-add">
                            <Button variant="soft" icon={<Plus size={16} aria-hidden />} onClick={() => setPicking(true)}>{t("Add food")}</Button>
                        </div>
                    )}
                </section>

                {isRecipe && (
                    <section className="food-editor-card" aria-labelledby="food-editor-steps">
                        <h2 id="food-editor-steps" className="ui-card-title">{t("Steps")}</h2>
                        {steps.length > 0 && (
                            <ReorderList label={t("Steps")} onReorder={order => setSteps(list => ordered(list, order))}
                                onRemove={key => setSteps(list => list.filter(s => s.key !== key))}
                                items={steps.map((s, i) => ({
                                    key: s.key, name: t("Step {n}", { n: i + 1 }),
                                    label: (
                                        <span className="food-editor-step">
                                            <span className="food-editor-step-number" aria-hidden>{i + 1}</span>
                                            <Textarea rows={2} value={s.text} maxLength={500} aria-label={t("Step {n}", { n: i + 1 })}
                                                onChange={e => setSteps(list => list.map(x => (x.key === s.key ? { ...x, text: e.target.value } : x)))} />
                                        </span>
                                    ),
                                }))} />
                        )}
                        {steps.length < MAX_STEPS && (
                            <div className="food-editor-add">
                                <Button variant="soft" icon={<Plus size={16} aria-hidden />}
                                    onClick={() => setSteps(list => [...list, { key: rowKey(), text: "" }])}>{t("Add step")}</Button>
                            </div>
                        )}
                    </section>
                )}

                {isRecipe && (
                    <section className="food-editor-card" aria-label={t("Yield")}>
                        <FieldGrid>
                            <Field label={t("Weight once cooked")} hint={t("Optional")}>
                                <Input type="text" inputMode="decimal" autoComplete="off" suffix="g" value={cooked}
                                    placeholder={rawGrams > 0 ? String(Math.round(rawGrams)) : ""} onChange={e => setCooked(e.target.value)} />
                            </Field>
                            <Field label={t("Servings")} hint={t("Optional")}>
                                <Input type="text" inputMode="numeric" autoComplete="off" value={servings} onChange={e => setServings(e.target.value)} />
                            </Field>
                        </FieldGrid>
                        <div className="food-editor-per" aria-live="polite">
                            {per100G && (
                                <p><span className="food-muted">{t("Per 100 g")}</span> <NutrientLine n={per100G} /></p>
                            )}
                            {per100G && perServing && (
                                <p>
                                    <span className="food-muted">{t("Per serving ({grams} g)", { grams: round1(perServing) })}</span>{" "}
                                    <NutrientLine n={recipePer100G([{ per100G, grams: perServing }], 100)} />
                                </p>
                            )}
                        </div>
                    </section>
                )}

                {rows.length > 0 && (
                    <section className="food-editor-card food-editor-totals" aria-labelledby="food-editor-total">
                        <h2 id="food-editor-total" className="ui-card-title">{t("Total")}</h2>
                        <p><NutrientLine n={totals} /></p>
                        <NutrientBreakdown n={totals} items={rows.map(rowNutrients)} targets={null} headingId="food-editor-nutrients" />
                    </section>
                )}

                <div className="food-sheet-foot">
                    {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                    {confirmDelete && <p className="ui-field-hint" role="status">{t("Entries you already logged keep their numbers. Tap again to delete.")}</p>}
                    <div className="food-foot-buttons">
                        {existing && (
                            <Button variant="danger-ghost" onClick={remove} disabled={saving}>
                                {confirmDelete ? t("Delete for good") : isRecipe ? t("Delete recipe") : t("Delete meal")}
                            </Button>
                        )}
                        <Button variant="primary" type="submit" busy={saving}>{isRecipe ? t("Save recipe") : t("Save meal")}</Button>
                    </div>
                </div>
            </form>

            {picking && createPortal(
                <AddFoodDialog date={localToday()} at={new Date()} targets={null} dayTotals={sumNutrients([])}
                    picker={{
                        recipes: !isRecipe,
                        onPick: item => setRows(list => [...list, foodRow(item.food!, item.preview.grams!, item.preview.servingName, item.preview.servingCount)]),
                    }}
                    onClose={() => setPicking(false)} onLogged={() => {}} />,
                document.body)}
            {pickingIcon && createPortal(
                <Overlay title={t("Choose icon")} onClose={() => setPickingIcon(false)} panelClassName="food-dialog food-sheet">
                    <IconPicker current={icon ?? iconFor(name)} onCancel={() => setPickingIcon(false)}
                        onPick={i => { setIcon(i); setPickingIcon(false); }} />
                </Overlay>,
                document.body)}
            {asking && createPortal(
                <UnsavedChangesDialog name={name.trim() || title} saving={saving} onCancel={() => setAsking(null)} onDiscard={asking.go}
                    onSave={() => { setAsking(null); void save(); }} />,
                document.body)}
        </>
    );
}

/** One food in the list: what it is, its calories, and the amount to change in place. */
function FoodRow({ row, onChange }: { row: EditorRow; onChange: (patch: Partial<EditorRow>) => void }) {
    const grams = rowGrams(row);
    return (
        <span className="food-editor-row">
            <span className="food-pick-icon"><FoodIcon name={row.name} icon={row.icon} /></span>
            <span className="food-editor-row-text">
                <span className="food-editor-row-name">{row.name}{row.brand && <span className="food-muted"> · {row.brand}</span>}</span>
                <span className="food-muted">{formatKcal(rowNutrients(row).kcal)} kcal</span>
            </span>
            {row.per100G && (
                <span className="food-editor-amount">
                    <Input type="text" inputMode="decimal" autoComplete="off" value={row.quantity} aria-invalid={grams === null || undefined}
                        aria-label={t("Amount of {name}", { name: row.name })} onChange={e => onChange({ quantity: e.target.value })} />
                    {row.servings.length > 0 ? (
                        <Select aria-label={t("Unit of {name}", { name: row.name })} value={row.unit}
                            options={[{ value: "", label: "g" }, ...row.servings.map(s => ({ value: s.name, label: s.name }))]}
                            onChange={unit => onChange({ unit, quantity: unit ? "1" : String(grams ?? 100) })} />
                    ) : <span className="food-muted">g</span>}
                </span>
            )}
        </span>
    );
}

export default RecipeEditor;
