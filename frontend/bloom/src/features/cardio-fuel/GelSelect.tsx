import { useEffect, useState } from "react";
import Field from "../../components/ui/Field.tsx";
import Select from "../../components/ui/Select.tsx";
import { getFoods, peekFoods } from "../food/api.ts";
import { gelOptions } from "./foodPicks.ts";
import type { FuelItem } from "./fuelPack.ts";
import { t } from "../../i18n/index.ts";

/** Takes one of your own foods along; nothing shows when none fits. */
export default function GelSelect({ taken, onPick }: { taken: string[]; onPick: (food: FuelItem) => void }) {
    const [foods, setFoods] = useState(() => peekFoods() ?? []);
    useEffect(() => { getFoods().then(setFoods, () => { /* the gel, drink and banana still work */ }); }, []);
    const options = gelOptions(foods).filter(o => !taken.includes(o.id));
    if (options.length === 0) return null;
    return (
        <Field label={t("Add from my foods")}>
            <Select value=""
                options={[{ value: "", label: t("Choose") }, ...options.map(o => ({ value: o.id, label: `${o.name} (${o.grams} g)` }))]}
                onChange={id => {
                    const food = options.find(o => o.id === id);
                    if (food) onPick(food);
                }} />
        </Field>
    );
}
