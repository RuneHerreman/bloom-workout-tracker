import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import FuelTimeline, { type FuelMark } from "./FuelTimeline.tsx";
import type { FuelPack } from "./fuelPack.ts";
import { t } from "../../i18n/index.ts";

const litres = (ml: number) => (ml / 1000).toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** On a long session the times would run into each other: then only some are written out. */
function marksAt(at: number[], minutes: number): FuelMark[] {
    let last = -Infinity;
    return at.map(m => {
        const room = ((m - last) / minutes) * 100 >= 14;
        if (room) last = m;
        return { at: m, major: true, unlabelled: !room };
    });
}

/** One thing to take, and the moments for it on the session's line. */
function Lane({ name, how, at, minutes }: { name: string; how: string; at: number[]; minutes: number }) {
    return (
        <div className="fuel-lane">
            <p><b>{name}</b><span className="fuel-muted">{how}</span></p>
            <FuelTimeline minutes={minutes} marks={marksAt(at, minutes)} label={t("When to take it: {name}", { name })} bare />
        </div>
    );
}

/** What a session needs, what to pack for it and when to take each. */
export default function FuelPlan({ pack, minutes, bottleMl }: { pack: FuelPack; minutes: number; bottleMl: number }) {
    const { mixed, water, food, sips } = pack;
    return (
        <>
            <Card as="section" aria-label={t("What you need")}>
                <CardHeader title={t("What you need")} />
                <StatGrid stats={[
                    { label: t("Carbs"), value: pack.carbsG, unit: "g", note: t("about {grams} g an hour", { grams: pack.gramsPerHour }) },
                    { label: t("Drink"), value: litres(pack.drinkMl), unit: "L", note: t("about {ml} ml an hour", { ml: Math.round((pack.drinkMl * 6) / minutes) * 10 }) },
                    { label: t("Salt"), value: pack.saltG.toLocaleString("en-GB"), unit: "g", note: t("in your drink") },
                ]} />
                <div className="ui-stat-group">
                    <h3 className="ui-stat-group-label">{t("Pack this")}</h3>
                    <table className="plain-table fuel-pack">
                        <thead><tr><th><span className="sr-only">{t("What")}</span></th><th>{t("Amount")}</th><th>{t("Carbs")}</th></tr></thead>
                        <tbody>
                            {food.map(f => <tr key={f.item.id}><td>{f.item.name}</td><td>{f.count} × {f.item.grams} g</td><td>{f.count * f.item.grams} g</td></tr>)}
                            {mixed && <tr><td>{t("Sports drink")}</td><td>{mixed.bottles} × {bottleMl} ml</td><td>{mixed.bottles * mixed.gramsEach} g</td></tr>}
                            {water > 0 && <tr><td>{t("Water")}</td><td>{water} × {bottleMl} ml</td><td>0 g</td></tr>}
                        </tbody>
                    </table>
                    {mixed && <p className="ui-field-hint">{t("Your own sports drink: {grams} g sugar and a pinch of salt per bottle.", { grams: mixed.gramsEach })}</p>}
                </div>
            </Card>
            <Card as="section" aria-label={t("When to take it")}>
                <CardHeader title={t("When to take it")} />
                {food.map(f => <Lane key={f.item.id} name={f.item.name} how={t("1 at a time")} at={f.at} minutes={minutes} />)}
                <Lane name={t("Drink")} how={t("{ml} ml every 20 min", { ml: sips.ml })} at={sips.at} minutes={minutes} />
            </Card>
        </>
    );
}
