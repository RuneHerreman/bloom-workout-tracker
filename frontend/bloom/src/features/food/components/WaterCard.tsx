import { useCallback, useEffect, useRef, useState } from "react";
import Button from "../../../components/ui/Button.tsx";
import Card from "../../../components/ui/Card.tsx";
import { useToast } from "../../../context/ToastContext.tsx";
import { getWaterDay, setWaterDay } from "../api.ts";
import type { WaterDayData } from "../types.ts";
import {t} from "../../../i18n/index.ts";

const MAX_ML = 10_000;
const litres = (ml: number) => String(Math.round(ml / 10) / 100);

/** The day's water against the goal, with one-tap amounts. */
export default function WaterCard({ date }: { date: string }) {
    const [water, setWater] = useState<WaterDayData | null>(null);
    const { showToast } = useToast();
    // Writes go one after another, so an older total never lands on top of a newer one.
    const queue = useRef<Promise<unknown>>(Promise.resolve());

    const load = useCallback(() => getWaterDay(date).catch(() => null), [date]);
    useEffect(() => {
        let live = true;
        void load().then(w => { if (live) setWater(w); });
        return () => { live = false; };
    }, [load]);

    // Another day's answer is never shown while this one loads.
    if (!water || water.date !== date) return null;

    const add = (delta: number) => {
        const ml = Math.min(MAX_ML, Math.max(0, water.ml + delta));
        setWater({ ...water, ml });
        queue.current = queue.current.then(() => setWaterDay(date, ml)).catch(async () => {
            showToast({ message: t("Couldn't save your water. Try again when you're online.") });
            const saved = await load();
            setWater(current => current?.date === date ? saved : current);
        });
    };

    return (
        <Card as="section" className="food-water" aria-label={t("Water")}>
            <p className="food-water-total" aria-live="polite">
                <b>{litres(water.ml)}</b>{" "}{t("of {value} L water", { value: litres(water.goalMl) })}
            </p>
            <div className="food-water-actions">
                <Button variant="ghost" size="sm" disabled={water.ml === 0} onClick={() => add(-250)}>{t("−250 ml")}</Button>
                <Button variant="soft" size="sm" onClick={() => add(250)}>{t("+250 ml")}</Button>
                <Button variant="soft" size="sm" onClick={() => add(500)}>{t("+500 ml")}</Button>
            </div>
        </Card>
    );
}
