import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Chip from "../../components/ui/Chip.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import { LengthPicker } from "../../components/ui/TimePicker.tsx";
import Select from "../../components/ui/Select.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import LoadingCard from "../../components/ui/LoadingCard.tsx";
import { useLoad } from "../insights/metric/useLoad.ts";
import { getCardioFuel, setGutLimit, type CardioFuel } from "./api.ts";
import type { FuelSport } from "./fuelMath.ts";
import { DRINK_ML, fuelPack, type Weather } from "./fuelPack.ts";
import { parseMinutes } from "./duration.ts";
import LimitSuggestion from "./LimitSuggestion.tsx";
import FuelBagField from "./FuelBagField.tsx";
import FuelPlan from "./FuelPlan.tsx";
import { BANANA_G, useFuelBag } from "./useFuelBag.ts";
import { usePlannedSessions } from "./usePlannedSessions.ts";
import { SPORTS } from "./sports.ts";
import { t } from "../../i18n/index.ts";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tools-shared.css";
import "../tool-pages/tool-pages.css";
import "./cardio-fuel.css";

const LIMITS = [30, 40, 50, 60, 70, 80, 90];
const WEATHER: { value: Weather; label: string }[] = [
    { value: "cool", label: t("Cool") }, { value: "mild", label: t("Mild") }, { value: "hot", label: t("Hot") },
];

/** What to bring on a run or ride and when to take it, from its length, the weather and what your stomach takes. */
export default function FuelCalculator() {
    const loaded = useLoad("cardio-fuel", getCardioFuel);
    /** The limit as you set it here. */
    const [changed, setFuel] = useState<CardioFuel | null>(null);
    const [notSaved, setFailed] = useState(false);
    const fuel = changed ?? loaded.data ?? null, failed = notSaved || !!loaded.error;
    // A logbook session links here with its own sport and time.
    const [params] = useSearchParams();
    const linked = params.has("time") || params.has("sport");
    const known = usePlannedSessions(), planned = known ?? [];
    /** A planned session, or your own; null = the first planned one, if there is any. */
    const [picked, setPicked] = useState<string | null>(linked ? "own" : null);
    const [own, setOwn] = useState<{ sport: FuelSport; time: number | null }>(() => ({ sport: params.get("sport") === "Cycling" ? "Cycling" : "Running", time: parseMinutes(params.get("time") ?? "") ?? 90 }));
    const bagState = useFuelBag();
    const { bag, change, gelG } = bagState;

    const session = picked === "own" ? undefined : planned.find(s => s.id === picked) ?? planned[0];
    const sport = session?.sport ?? own.sport, time = session ? session.minutes : own.time;
    /** Changing a planned session makes it your own. */
    const edit = (next: Partial<typeof own>) => { setOwn({ sport, time, ...next }); setPicked("own"); };

    const limit = fuel?.limitGramsPerHour ?? 60;
    const items = [
        ...(bag.gel ? [{ id: "gel", name: t("Gel"), grams: gelG }] : []),
        ...(bag.banana ? [{ id: "banana", name: t("Banana"), grams: BANANA_G }] : []),
        ...bag.foods,
    ];
    const pack = time ? fuelPack({ minutes: time, limit, weather: bag.weather, bottleMl: bag.bottleMl, mix: bag.drink, items }) : null;

    // The first planned session fills everything in: nothing jumps when it arrives.
    if ((!known && !linked) || loaded.loading) return (
        <div className="page-body tool-body cardio-fuel-page">
            <LoadingCard className="tool-rail" title={t("Your session")} height="20.875rem" />
            <div className="tool-main">
                <LoadingCard title={t("What you need")} height="var(--fuel-need-height)" />
                <LoadingCard title={t("When to take it")} height="8.125rem" />
            </div>
        </div>
    );

    return (
        <div className="page-body tool-body cardio-fuel-page">
            <Card as="aside" className="tool-rail" aria-label={t("Your session")}>
                <CardHeader title={t("Your session")} />
                {failed && <p role="alert">{t("Couldn't load this.")}</p>}
                {planned.length > 0 && (
                    <Field label={t("From your plan")}>
                        <div className="fuel-unit-chips" role="group" aria-label={t("From your plan")}>
                            {planned.map(s => <Chip key={s.id} selected={s === session} onClick={() => setPicked(s.id)}>{s.label}</Chip>)}
                            <Chip selected={!session} onClick={() => edit({})}>{t("Another session")}</Chip>
                        </div>
                    </Field>
                )}
                <FieldGrid>
                    <Field label={t("Sport")}><Select value={sport} options={SPORTS.filter(s => s.value !== "Triathlon")} onChange={v => edit({ sport: v })} /></Field>
                    <Field label={t("Duration")}><LengthPicker required value={time} onChange={m => edit({ time: m })} /></Field>
                </FieldGrid>
                <Field label={t("Weather")} info={t("{cool} ml an hour when it's cool, {mild} when it's mild, {hot} when it's hot. Everyone sweats differently: drink more when you're thirsty.", DRINK_ML)}>
                    <Segmented label={t("Weather")} fill value={bag.weather} onChange={weather => change({ weather })} options={WEATHER} />
                </Field>
                <Field label={t("Most carbs you can take")} info={t("The most carbs an hour your stomach takes. Raise it as you train with it.")}>
                    <Select value={String(limit)} disabled={!fuel}
                        options={LIMITS.map(l => ({ value: String(l), label: t("{grams} g an hour", { grams: l }) }))}
                        onChange={v => { setGutLimit(Number(v)).then(setFuel, () => setFailed(true)); }} />
                </Field>
                <FuelBagField fuel={bagState} strongestG={Math.floor(bag.bottleMl * limit / 3000) * 5} />
            </Card>
            <div className="tool-main">
                {fuel && <LimitSuggestion fuel={fuel} onChange={setFuel} />}
                {pack && time && (items.length > 0 || bag.drink)
                    ? <FuelPlan pack={pack} minutes={time} bottleMl={bag.bottleMl} />
                    : (
                        <Card as="section" aria-label={t("What you need")}>
                            <CardHeader title={t("What you need")} />
                            <p className="fuel-muted">{!time ? t("Pick how long it takes.") : pack ? t("Pick what you'll use.") : t("Under an hour: water is enough.")}</p>
                        </Card>
                    )}
                <p className="fuel-muted">{t("Not medical advice. Try it in training first.")}</p>
            </div>
        </div>
    );
}
