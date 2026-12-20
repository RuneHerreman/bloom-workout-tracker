import { useEffect, useState } from "react";
import Field from "../../components/ui/Field.tsx";
import Select from "../../components/ui/Select.tsx";
import { getFoods, peekFoods } from "../food/api.ts";
import { gelOptions } from "./foodPicks.ts";
import { t } from "../../i18n/index.ts";

/** Fills the grams per gel from one of your own foods; nothing shows when none fits. */
export default function GelSelect({ onPick }: { onPick: (grams: number) => void }) {
    const [foods, setFoods] = useState(() => peekFoods() ?? []);
    const [picked, setPicked] = useState("");
    useEffect(() => { getFoods().then(setFoods, () => { /* typing the grams still works */ }); }, []);
    const options = gelOptions(foods);
    if (options.length === 0) return null;
    return (
        <Field label={t("Gel or drink from my foods")}>
            <Select value={picked}
                options={[{ value: "", label: t("Choose") }, ...options.map(o => ({ value: o.id, label: `${o.name} (${o.grams} g)` }))]}
                onChange={id => {
                    setPicked(id);
                    const option = options.find(o => o.id === id);
                    if (option) onPick(option.grams);
                }} />
        </Field>
    );
}
