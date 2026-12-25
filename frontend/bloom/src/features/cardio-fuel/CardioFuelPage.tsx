import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageHeader from "../../components/ui/PageHeader.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import { LengthPicker } from "../../components/ui/TimePicker.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { useBodyWeight } from "../body/useBodyWeight.ts";
import { localToday } from "../body/api.ts";
import { deleteRace, getCardioFuel, saveRace, setGutLimit, type CardioFuel, type Race } from "./api.ts";
import { readGel, rememberGel } from "./gel.ts";
import { DEFAULT_GEL_G, raceMeals, type FuelSport } from "./fuelMath.ts";
import { formatMinutes, parseMinutes } from "./duration.ts";
import LimitSuggestion from "./LimitSuggestion.tsx";
import { useMealIdeas } from "./MealPicks.tsx";
import GelSelect from "./GelSelect.tsx";
import FuelChoice from "./FuelChoice.tsx";
import { useFuelChoice } from "./useFuelChoice.ts";
import FuelSchedule from "./FuelSchedule.tsx";
import RaceForm from "./RaceForm.tsx";
import { SPORTS } from "./sports.ts";
import { locale, t } from "../../i18n/index.ts";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tools-shared.css";
import "./cardio-fuel.css";

const LIMITS = [30, 40, 50, 60, 70, 80, 90];

const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
/** "HH:mm" a number of hours before the start. */
const before = (start: string, hours: number) => `${String((Number(start.slice(0, 2)) + 24 - hours) % 24).padStart(2, "0")}${start.slice(2, 5)}`;

/** The meals around a race, then what to take during it. */
function Plan({ race, weightKg, limit, gelG, bottleMl }: { race: Race; weightKg: number | null; limit: number; gelG: number; bottleMl: number | null }) {
    const meals = weightKg ? raceMeals(race.minutes, weightKg) : null;
    const ideas = useMealIdeas();
    return (
        <div className="fuel-plan">
            {meals ? (
                <StatGrid groups={[{ label: t("Carbs"), stats: [
                    ...(meals.dayBeforeCarbs ? [{ label: t("Day before"), value: meals.dayBeforeCarbs, unit: "g", note: ideas(meals.dayBeforeCarbs) }] : []),
                    { label: t("Breakfast {time}", { time: before(race.startTime, 3) }), value: meals.breakfastCarbs, unit: "g", note: ideas(meals.breakfastCarbs) },
                    { label: t("After the race"), value: meals.afterCarbs, unit: `g ${t("+ {grams} g protein", { grams: meals.afterProtein })}`, note: ideas(meals.afterCarbs) },
                ] }]} />
            ) : (
                <p className="fuel-muted">{t("Log your weight to see the meals.")} <Button variant="link" to="/insights">{t("Log weight")}</Button></p>
            )}
            <section className="ui-stat-group" aria-label={t("During the race")}>
                <h3 className="ui-stat-group-label" aria-hidden>{t("During the race")}</h3>
                <FuelSchedule session={race} limit={limit} gelG={gelG} bottleMl={bottleMl} />
            </section>
        </div>
    );
}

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
    const [openId, setOpenId] = useState<string | null>(null);
    /** `"new"`, a race id, or closed. */
    const [editing, setEditing] = useState<string | null>(null);
    const anchor = useRef<HTMLElement | null>(null);
    const weightAt = useBodyWeight();
    const weightKg = weightAt(new Date().toISOString());

    useEffect(() => { getCardioFuel().then(setFuel, () => setFailed(true)); }, []);

    const limit = fuel?.limitGramsPerHour ?? 60;
    const gelG = Number(gel) > 0 ? Number(gel) : DEFAULT_GEL_G;
    const minutes = time;
    const today = localToday();
    const races = fuel?.races ?? [];
    const upcoming = races.filter(r => r.date >= today);
    const past = races.filter(r => r.date < today).reverse();
    const shown = openId ?? upcoming[0]?.id ?? null;

    function edit(id: string, from: HTMLElement) {
        anchor.current = from;
        setEditing(id);
    }

    function changeGel(value: string) {
        setGel(value);
        rememberGel(value);
    }

    const raceList = (list: Race[]) => (
        <ul className="fuel-races">
            {list.map(r => (
                <li key={r.id} className="fuel-race">
                    <div className="fuel-race-head">
                        <button type="button" className="fuel-race-toggle" aria-expanded={shown === r.id} onClick={() => setOpenId(shown === r.id ? "" : r.id)}>
                            <b>{r.name}</b>
                            <span className="fuel-muted">
                                {fmtDate(r.date)} · {r.startTime.slice(0, 5)} · {SPORTS.find(s => s.value === r.sport)?.label}
                                {r.distanceKm ? ` · ${t("{km} km", { km: r.distanceKm })}` : ""} · {formatMinutes(r.minutes)}
                            </span>
                        </button>
                        <Button variant="ghost" size="sm" onClick={e => edit(r.id, e.currentTarget as HTMLElement)}>{t("Edit")}</Button>
                    </div>
                    {shown === r.id && <Plan race={r} weightKg={weightKg} limit={limit} gelG={gelG} bottleMl={bottle} />}
                </li>
            ))}
        </ul>
    );

    return (
        <div className="insights-page tool-page cardio-fuel-page">
            <PageHeader title={t("Cardio fuel")} subtitle={t("What to eat and drink for long sessions and races")}
                actions={<Button variant="primary" onClick={e => edit("new", e.currentTarget as HTMLElement)}>{t("Add a race")}</Button>} />

            <div className="page-body">
            {fuel && <LimitSuggestion fuel={fuel} onChange={setFuel} />}

            <div className="fuel-body">
                <Card as="section" aria-label={t("Races")}>
                    <CardHeader title={t("Races")} />
                    {failed ? <p role="alert">{t("Couldn't load this.")}</p>
                        : fuel && races.length === 0 ? <EmptyState>{t("No races yet.")}</EmptyState>
                            : <>{raceList(upcoming)}{past.length > 0 && <><h3 className="ui-stat-group-label">{t("Past")}</h3>{raceList(past)}</>}</>}
                </Card>

                <div ref={calculator}>
                <Card as="section" aria-label={t("Calculator")}>
                    <CardHeader title={t("Calculator")} />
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

            <p className="fuel-muted">{t("General guidance, not medical advice. Try everything in training first, never for the first time on race day.")}</p>
            </div>

            {editing && (
                <RaceForm race={races.find(r => r.id === editing) ?? null} anchor={anchor} onClose={() => setEditing(null)}
                    onSave={async race => { setFuel(await saveRace(race)); setOpenId(race.id); }}
                    onDelete={async id => setFuel(await deleteRace(id))} />
            )}
        </div>
    );
}

export default function CardioFuelPage() {
    const { preferences } = usePreferences();
    return cardioFuelOn(preferences) ? <CardioFuelContent /> : <ModuleOffPage title={t("Cardio fuel")} />;
}
