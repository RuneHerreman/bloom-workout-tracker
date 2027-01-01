import { useRef, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import Chip from "../../components/ui/Chip.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { Plus } from "../../components/icons/index.tsx";
import GelSelect from "./GelSelect.tsx";
import { BANANA_G, BOTTLES, type useFuelBag } from "./useFuelBag.ts";
import { t } from "../../i18n/index.ts";

/** What you'll use: tap to take it along. Sizes and your own foods are in a popup. */
export default function FuelBagField({ fuel, strongestG }: { fuel: ReturnType<typeof useFuelBag>; /** What a bottle holds at most. */ strongestG: number }) {
    const { bag, change, gel, gelG, changeGel } = fuel;
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLDivElement>(null);
    return (
        <Field label={t("What you'll use")}>
            <div className="fuel-unit-chips" role="group" aria-label={t("What you'll use")}>
                <Chip selected={bag.gel} onClick={() => change({ gel: !bag.gel })}>{t("Gel, {grams} g", { grams: gelG })}</Chip>
                <Chip selected={bag.drink} onClick={() => change({ drink: !bag.drink })}>{t("Sports drink, {grams} g", { grams: strongestG })}</Chip>
                <Chip selected={bag.banana} onClick={() => change({ banana: !bag.banana })}>{t("Banana, {grams} g", { grams: BANANA_G })}</Chip>
                {bag.foods.map(f => <Chip key={f.id} selected onClick={() => change({ foods: bag.foods.filter(x => x.id !== f.id) })}>{`${f.name}, ${f.grams} g`}</Chip>)}
                <div ref={trigger}><Button variant="soft" size="sm" icon={<Plus aria-hidden />} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>{t("Add or change")}</Button></div>
            </div>
            {open && (
                <Sheet title={t("What you'll use")} anchor={trigger} onClose={() => setOpen(false)} width={20}>
                    <div className="tool-sheet">
                        <Field label={t("Carbs in a gel")}><Input value={gel} suffix="g" inputMode="numeric" onChange={e => changeGel(e.target.value)} /></Field>
                        <Field label={t("Bottle size")}>
                            <Segmented label={t("Bottle size")} fill value={String(bag.bottleMl)} onChange={ml => change({ bottleMl: Number(ml) })}
                                options={BOTTLES.map(ml => ({ value: String(ml), label: `${ml} ml` }))} />
                        </Field>
                        <GelSelect taken={bag.foods.map(f => f.id)} onPick={food => change({ foods: [...bag.foods, food] })} />
                    </div>
                </Sheet>
            )}
        </Field>
    );
}
