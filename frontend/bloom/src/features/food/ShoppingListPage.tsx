import { useState } from "react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import { Share2 } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { useToday } from "../../hooks/useToday.ts";
import { t, tn } from "../../i18n/index.ts";
import { retryLoads, useLoad } from "../insights/metric/useLoad.ts";
import { getShoppingList } from "./api.ts";
import { FoodIcon } from "./components/FoodIcon.tsx";
import { shoppingAmount } from "./foodMath.ts";
import { isTicked, readTicks, toggleTick } from "./shoppingTicks.ts";
import { shiftDate } from "./timeline.ts";
import type { ShoppingItemData } from "./types.ts";
import "../../assets/css/tools-shared.css";
import "./food.css";

const PERIODS = ["3", "7", "14"] as const;
type Period = (typeof PERIODS)[number];

const lineOf = (i: ShoppingItemData) => [i.name, shoppingAmount(i)].filter(Boolean).join(" · ");

function ShoppingList() {
    const { today, refresh } = useToday();
    const [period, setPeriod] = useState<Period>("7");
    const { data, error } = useLoad(`food:shopping:${today}:${period}:${refresh}`, () => getShoppingList(today, new Date(), Number(period)), undefined, true);
    const [ticks, setTicks] = useState(() => readTicks(today));
    const { showToast } = useToast();
    const open = data?.filter(i => !isTicked(ticks, i)) ?? [];
    const done = data?.filter(i => isTicked(ticks, i)) ?? [];

    /** What's still to buy, as text: the share sheet on a phone, otherwise copied. */
    async function share() {
        const text = open.map(lineOf).join("\n");
        if (window.matchMedia("(pointer: coarse)").matches && navigator.share) {
            try { await navigator.share({ title: t("Shopping list"), text }); } catch { /* closed again */ }
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            showToast({ message: t("Copied") });
        } catch {
            showToast({ message: t("Couldn't copy, try again.") });
        }
    }

    return (
        <div className="insights-page tool-page food-page food-editor-page">
            <HeaderComponent title={t("Shopping list")} back={{ to: "/food", label: t("Food") }}
                action={open.length > 0 && <Button variant="soft" icon={<Share2 size={16} aria-hidden />} onClick={() => void share()}>{t("Share")}</Button>} />
            <div className="page-body reading">
                <Segmented label={t("Days ahead")} value={period} onChange={setPeriod} className="food-shopping-days"
                    options={PERIODS.map(p => ({ value: p, label: tn(Number(p), "{count} day", "{count} days") }))} />
                {error && !data ? <LoadFailed onRetry={retryLoads}>{t("Couldn't load your shopping list.")}</LoadFailed>
                    : !data ? <SkeletonRows count={6} height="2.75rem" label={t("Loading")} />
                    : data.length === 0 ? (
                        <EmptyState ghost="rows" rows={4} action={<Button variant="soft" to={`/food?date=${shiftDate(today, 1)}`}>{t("Plan tomorrow")}</Button>}>
                            {t("No food planned yet")}
                        </EmptyState>
                    ) : (
                        <Card>
                            <ul className="food-shopping" aria-label={t("Shopping list")}>
                                {[...open, ...done].map(i => (
                                    <li key={i.key}>
                                        <label className="food-shopping-row">
                                            <Checkbox checked={isTicked(ticks, i)} onChange={() => setTicks(list => toggleTick(list, i))} />
                                            <span className="food-pick-icon"><FoodIcon name={i.name} icon={i.icon} /></span>
                                            <span className="food-shopping-name">{i.name}{i.brand && <span className="food-muted"> · {i.brand}</span>}</span>
                                            <span className="food-shopping-amount">{shoppingAmount(i)}</span>
                                        </label>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    )}
            </div>
        </div>
    );
}

/** `/food/shopping`: everything needed for the food planned ahead, to tick off in the shop. */
function ShoppingListPage() {
    return useFeature("nutrition") ? <ShoppingList /> : <ModuleOffPage setting="nutrition" title={t("Shopping list")} />;
}

export default ShoppingListPage;
