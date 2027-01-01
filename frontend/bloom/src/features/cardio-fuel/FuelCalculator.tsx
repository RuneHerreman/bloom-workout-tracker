import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Field from "../../components/ui/Field.tsx";
import { LengthPicker } from "../../components/ui/TimePicker.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { getCardioFuel, setGutLimit, type CardioFuel } from "./api.ts";
import { readGel, rememberGel } from "./gel.ts";
import { DEFAULT_GEL_G, type FuelSport } from "./fuelMath.ts";
import { parseMinutes } from "./duration.ts";
import LimitSuggestion from "./LimitSuggestion.tsx";
import GelSelect from "./GelSelect.tsx";
import FuelChoice from "./FuelChoice.tsx";
import { useFuelChoice } from "./useFuelChoice.ts";
import FuelSchedule from "./FuelSchedule.tsx";
import { SPORTS } from "./sports.ts";
import { t } from "../../i18n/index.ts";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tools-shared.css";
import "../tool-pages/tool-pages.css";
import "./cardio-fuel.css";

const LIMITS = [30, 40, 50, 60, 70, 80, 90];

/** The carbs to take during a run or ride, from its length and what your stomach takes. */
export default function FuelCalculator() {
    const [fuel, setFuel] = useState<CardioFuel | null>(null);
    const [failed, setFailed] = useState(false);
    // A logbook session links here with its own sport and time.
    const [params] = useSearchParams();
    const [sport, setSport] = useState<FuelSport>(params.get("sport") === "Cycling" ? "Cycling" : "Running");
    const [time, setTime] = useState<number | null>(() => parseMinutes(params.get("time") ?? "") ?? 90);
    const [gel, setGel] = useState(() => String(readGel()));
    const [bottle, setBottle] = useFuelChoice();
    useEffect(() => { getCardioFuel().then(setFuel, () => setFailed(true)); }, []);

    const limit = fuel?.limitGramsPerHour ?? 60;
    const gelG = Number(gel) > 0 ? Number(gel) : DEFAULT_GEL_G;

    function changeGel(value: string) {
        setGel(value);
        rememberGel(value);
    }

    return (
        <div className="page-body tool-body cardio-fuel-page">
            <Card as="aside" className="tool-rail" aria-label={t("Your session")}>
                {failed && <p role="alert">{t("Couldn't load this.")}</p>}
                <Segmented label={t("Sport")} size="sm" options={SPORTS.filter(s => s.value !== "Triathlon")} value={sport} onChange={setSport} />
                <Field label={t("Duration")}><LengthPicker required value={time} onChange={setTime} /></Field>
                <Field label={t("Gut limit")} info={t("The most carbs an hour your stomach takes. Raise it as you train with it.")}>
                    <Select value={String(limit)} disabled={!fuel}
                        options={LIMITS.map(l => ({ value: String(l), label: t("{grams} g/h", { grams: l }) }))}
                        onChange={v => { setGutLimit(Number(v)).then(setFuel, () => setFailed(true)); }} />
                </Field>
                <FuelChoice bottle={bottle} onChange={setBottle} />
                {!bottle && <>
                    <Field label={t("Per gel")}><Input value={gel} suffix="g" inputMode="numeric" onChange={e => changeGel(e.target.value)} /></Field>
                    <GelSelect onPick={g => changeGel(String(g))} />
                </>}
            </Card>
            <div className="tool-main">
                {fuel && <LimitSuggestion fuel={fuel} onChange={setFuel} />}
                <Card as="section" aria-label={t("What to take")}>
                    <CardHeader title={t("What to take")} />
                    {time ? <FuelSchedule session={{ sport, minutes: time }} limit={limit} gelG={gelG} bottleMl={bottle} />
                        : <p className="fuel-muted">{t("Type a time like 1:30.")}</p>}
                </Card>
                <p className="fuel-muted">{t("Not medical advice. Try it in training first.")}</p>
            </div>
        </div>
    );
}
