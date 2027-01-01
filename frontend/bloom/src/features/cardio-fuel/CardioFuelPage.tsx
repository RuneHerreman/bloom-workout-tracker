import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageHeader from "../../components/ui/PageHeader.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import { LengthPicker } from "../../components/ui/TimePicker.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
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
import "./cardio-fuel.css";

const LIMITS = [30, 40, 50, 60, 70, 80, 90];

function CardioFuelContent() {
    const [fuel, setFuel] = useState<CardioFuel | null>(null);
    const [failed, setFailed] = useState(false);
    // A logbook session links here with its own sport and time.
    const [params] = useSearchParams();
    const [sport, setSport] = useState<FuelSport>(params.get("sport") === "Cycling" ? "Cycling" : "Running");
    const [time, setTime] = useState<number | null>(() => parseMinutes(params.get("time") ?? "") ?? 90);
    const calculator = useRef<HTMLDivElement>(null);
    const linked = params.has("time");
    useEffect(() => { if (linked) calculator.current?.scrollIntoView({ block: "nearest" }); }, [linked]);
    const [gel, setGel] = useState(() => String(readGel()));
    const [bottle, setBottle] = useFuelChoice();
    useEffect(() => { getCardioFuel().then(setFuel, () => setFailed(true)); }, []);

    const limit = fuel?.limitGramsPerHour ?? 60;
    const gelG = Number(gel) > 0 ? Number(gel) : DEFAULT_GEL_G;
    const minutes = time;

    function changeGel(value: string) {
        setGel(value);
        rememberGel(value);
    }

    return (
        <div className="insights-page tool-page cardio-fuel-page">
            <PageHeader title={t("Cardio fuel")} actions={<Button variant="soft" to="/races">{t("Races")}</Button>} />

            <div className="page-body reading">
            {fuel && <LimitSuggestion fuel={fuel} onChange={setFuel} />}

            <div className="fuel-body">
                <div ref={calculator}>
                <Card as="section" aria-label={t("Calculator")}>
                    <CardHeader title={t("Calculator")} />
                    {failed && <p role="alert">{t("Couldn't load this.")}</p>}
                    <Segmented label={t("Sport")} size="sm" options={SPORTS.filter(s => s.value !== "Triathlon")} value={sport} onChange={setSport} />
                    <FieldGrid cols={3}>
                        <Field label={t("Duration")}><LengthPicker required value={time} onChange={setTime} /></Field>
                        <Field label={t("Per gel")}><Input value={gel} suffix="g" inputMode="numeric" onChange={e => changeGel(e.target.value)} /></Field>
                        <Field label={t("Gut limit")} info={t("The most carbs an hour your stomach takes. Raise it as you train with it.")}>
                            <Select value={String(limit)} disabled={!fuel}
                                options={LIMITS.map(l => ({ value: String(l), label: t("{grams} g/h", { grams: l }) }))}
                                onChange={v => { setGutLimit(Number(v)).then(setFuel, () => setFailed(true)); }} />
                        </Field>
                    </FieldGrid>
                    <FuelChoice bottle={bottle} onChange={setBottle} />
                    {!bottle && <GelSelect onPick={g => changeGel(String(g))} />}
                    {minutes ? <FuelSchedule session={{ sport, minutes }} limit={limit} gelG={gelG} bottleMl={bottle} />
                        : <p className="fuel-muted">{t("Type a time like 1:30.")}</p>}
                </Card>
                </div>
            </div>

            <p className="fuel-muted">{t("Not medical advice. Try it in training first.")}</p>
            </div>
        </div>
    );
}

export default function CardioFuelPage() {
    const { preferences } = usePreferences();
    return cardioFuelOn(preferences) ? <CardioFuelContent /> : <ModuleOffPage setting="cardioFuel" title={t("Cardio fuel")} />;
}
