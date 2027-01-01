import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import KindIcon from "../../components/ui/KindIcon.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import { saveRace, type Race } from "../cardio-fuel/api.ts";
import RaceForm from "./RaceForm.tsx";
import { clock } from "./raceMath.ts";
import { daysToGo, raceDate, raceDistance } from "./raceText.ts";
import { useRaces } from "./useRaces.ts";
import { t } from "../../i18n/index.ts";
import "./races.css";

/** The sport's icon: a triathlon starts in the water. */
const ICON = { Running: { name: "run", discipline: "Run" }, Cycling: { name: "ride", discipline: "Ride" }, Triathlon: { name: "swim", discipline: "Swim" } } as const;

function RacesContent() {
    const { fuel, failed, retry } = useRaces();
    const [adding, setAdding] = useState(false);
    const anchor = useRef<HTMLElement | null>(null);
    const navigate = useNavigate();
    const today = localToday();
    const ahead = fuel?.races.filter(r => r.date >= today) ?? [];
    const done = fuel?.races.filter(r => r.date < today).reverse() ?? [];
    const add = (from: HTMLElement) => { anchor.current = from; setAdding(true); };
    const row = (r: Race) => (
        <ListCardItem key={r.id} to={`/races/${r.id}`} leading={<KindIcon kind="cardio" exercise={ICON[r.sport]} decorative />}
            trailing={r.date >= today ? daysToGo(r.date, today) : r.result ? clock(r.result.seconds) : null}>
            <span className="race-row-name">{r.name}</span>
            <span className="race-muted">{[raceDate(r.date), raceDistance(r), r.date >= today ? clock(r.minutes * 60) : ""].filter(Boolean).join(" · ")}</span>
        </ListCardItem>
    );
    return (
        <div className="races-page">
            <PageHeader title={t("Races")} actions={<Button variant="primary" onClick={e => add(e.currentTarget as HTMLElement)}>{t("Add a race")}</Button>} />
            <div className="page-body reading">
                {failed && <LoadFailed onRetry={retry}>{t("Couldn't load your races.")}</LoadFailed>}
                {!fuel && !failed && <SkeletonRows count={3} height="4rem" gap="var(--grid-gap)" label={t("Loading")} />}
                {fuel && fuel.races.length === 0 && <EmptyState ghost="rows" rows={4}>{t("No races yet")}</EmptyState>}
                {ahead.length > 0 && <ListCard label={t("Races ahead")}>{ahead.map(row)}</ListCard>}
                {done.length > 0 && <section className="races-done"><SectionHeader title={t("Done")} /><ListCard label={t("Done")}>{done.map(row)}</ListCard></section>}
            </div>
            {adding && <RaceForm race={null} anchor={anchor} onClose={() => setAdding(false)} onSave={async race => { await saveRace(race); navigate(`/races/${race.id}`); }} />}
        </div>
    );
}

export default function RacesPage() {
    return useFeature("cardio") ? <RacesContent /> : <ModuleOffPage setting="cardio" title={t("Races")} />;
}
