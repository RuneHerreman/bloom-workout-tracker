import { useEffect, useRef, useState } from "react";
import PageHeader from "../../components/ui/PageHeader.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import { deleteSession, listSessions, type Session, type Sport } from "./api.ts";
import { flushOutbox, pending, saveOrQueue } from "./outbox.ts";
import { cachedSessions, rememberSessions } from "./guide.ts";
import { getLogs, peekLogs } from "../logbook/api.ts";
import { getZones } from "../zones/api.ts";
import { formatRange, zoneRanges } from "../zones/zones.ts";
import { isDone, recentPace } from "./history.ts";
import CardioSessionFuel from "../cardio-fuel/CardioSessionFuel.tsx";
import SessionEditor from "./SessionEditor.tsx";
import { SPORTS } from "./sports.ts";
import { formatClock, intensity, parseClock, quickSession, totals, unroll } from "./stepMath.ts";
import { locale, t } from "../../i18n/index.ts";
import "./cardio-sessions.css";

const STEP_LABEL = { WarmUp: t("Warm-up"), Work: t("Work"), Recovery: t("Recovery"), CoolDown: t("Cool-down") } as const;

const km = (metres: number) => Math.round(metres / 100) / 10;
const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" });

/** One bar per step, as wide as it lasts and as tall as it is hard. */
function IntensityBar({ session, pace }: { session: Session; pace: number | null }) {
    const steps = unroll(session.blocks);
    const secondsOf = (s: Session["blocks"][number]["steps"][number]) =>
        totals({ sport: session.sport, blocks: [{ repeats: 1, steps: [s] }] }, pace).seconds || (s.endsBy === "Time" ? s.amount : 60);
    return (
        <div className="cs-bar" role="img" aria-label={t("How hard each step is")}>
            {steps.map((s, i) => (
                <span key={i} className={`cs-bar-step ${s.kind}`} style={{ flexGrow: secondsOf(s), height: `${Math.round(intensity(s) * 100)}%` }} />
            ))}
        </div>
    );
}

function Summary({ session, pace }: { session: Session; pace: number | null }) {
    const { seconds, metres } = totals(session, pace);
    const bits = [
        seconds > 0 && formatClock(seconds),
        metres > 0 && (session.sport === "Swim" ? `${metres} m` : `${km(metres)} km`),
    ].filter(Boolean);
    return <span className="cs-muted">{bits.join(" · ")}</span>;
}

function StepList({ session, bounds }: { session: Session; bounds: number[] | null }) {
    return (
        <ul className="cs-steps">
            {session.blocks.map((b, i) => (
                <li key={i}>
                    {b.repeats > 1 && <b>{`${b.repeats} × `}</b>}
                    {b.steps.map(s => {
                        const amount = s.endsBy === "Time" ? formatClock(s.amount) : session.sport === "Swim" ? `${s.amount} m` : `${km(s.amount)} km`;
                        const target = s.target === "Pace" ? ` @ ${formatClock(s.targetValue ?? 0)}` : s.target === "HeartRateZone" ? ` Z${s.targetValue}${bounds && s.targetValue ? ` (${formatRange(zoneRanges(bounds)[s.targetValue - 1])} ${t("bpm")})` : ""}` : "";
                        return `${STEP_LABEL[s.kind]} ${amount}${target}`;
                    }).join(" · ")}
                </li>
            ))}
        </ul>
    );
}

function QuickLog({ onSave }: { onSave: (s: Session) => Promise<unknown> }) {
    const [sport, setSport] = useState<Sport>("Run");
    const [distance, setDistance] = useState("");
    const [time, setTime] = useState("");
    const [busy, setBusy] = useState(false);
    const num = Number(distance.replace(",", "."));
    const seconds = parseClock(time) ?? (/^\d{1,4}$/.test(time.trim()) ? Number(time) * 60 : null);
    const ready = num > 0 && !!seconds;
    return (
        <form className="cs-form" onSubmit={async e => {
            e.preventDefault();
            if (!ready || !seconds) return;
            setBusy(true);
            try {
                await onSave(quickSession(crypto.randomUUID(), sport, Math.round(sport === "Swim" ? num : num * 1000), seconds, localToday()));
                setDistance(""); setTime("");
            } finally { setBusy(false); }
        }}>
            <Segmented label={t("Sport")} fill size="sm" options={SPORTS} value={sport} onChange={setSport} />
            <FieldGrid>
                <Field label={sport === "Swim" ? t("Metres") : t("Kilometres")}><Input value={distance} inputMode="decimal" onChange={e => setDistance(e.target.value)} /></Field>
                <Field label={t("Time")}><Input value={time} placeholder="45:00" onChange={e => setTime(e.target.value)} /></Field>
            </FieldGrid>
            <Button type="submit" variant="primary" disabled={!ready || busy}>{t("Log it")}</Button>
        </form>
    );
}

function CardioSessionsContent() {
    const [sessions, setSessions] = useState<Session[] | null>(null);
    const [failed, setFailed] = useState(false);
    /** `"new"`, a session id, or closed. */
    const [editing, setEditing] = useState<string | null>(null);
    const [logs, setLogs] = useState(() => peekLogs() ?? []);
    const [bounds, setBounds] = useState<number[] | null>(null);
    const anchor = useRef<HTMLElement | null>(null);

    useEffect(() => {
        getLogs().then(setLogs, () => { /* no history: no pace fallback, nothing done */ });
        getZones().then(z => setBounds((z.zones ?? z.automatic).upperBounds), () => { /* no bpm ranges */ });
    }, []);
    useEffect(() => {
        const merge = (list: Session[]) => [...pending().filter(q => !list.some(s => s.id === q.id)), ...list];
        const load = () => flushOutbox().then(() => listSessions()).then(list => { rememberSessions(list); setSessions(merge(list)); },
            // Offline: what was seen last time plus what is waiting to be sent.
            () => { const kept = cachedSessions(); if (kept.length || pending().length) setSessions(merge(kept)); else setFailed(true); });
        void load();
        // Back online: send what was kept offline.
        window.addEventListener("online", load);
        return () => window.removeEventListener("online", load);
    }, []);

    const upsert = (s: Session) => setSessions(list => [s, ...(list ?? []).filter(x => x.id !== s.id)]
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")));
    const edit = (id: string, from: HTMLElement) => { anchor.current = from; setEditing(id); };

    return (
        <div className="cs-page">
            <PageHeader title={t("Cardio sessions")} subtitle={t("Runs, rides and swims built from steps")}
                actions={<Button variant="primary" onClick={e => edit("new", e.currentTarget as HTMLElement)}>{t("New session")}</Button>} />
            <div className="cs-body">
                <Card as="section" aria-label={t("Sessions")}>
                    <CardHeader title={t("Sessions")} />
                    {failed ? <p role="alert">{t("Couldn't load this.")}</p>
                        : sessions && sessions.length === 0 ? <EmptyState>{t("No sessions yet.")}</EmptyState>
                            : (
                                <ul className="cs-list">
                                    {(sessions ?? []).map(s => (
                                        <li key={s.id} className="cs-item">
                                            <div className="cs-item-head">
                                                <div className="cs-item-title">
                                                    <b>{s.name}</b>
                                                    <span className="cs-muted">{SPORTS.find(x => x.value === s.sport)?.label}{s.date ? ` · ${fmtDate(s.date)}` : ""}{isDone(s, logs) ? ` · ${t("Done")}` : ""}</span>
                                                    <Summary session={s} pace={recentPace(s.sport, logs)} />
                                                </div>
                                                <Button variant="soft" size="sm" to={`/cardio-sessions/${s.id}/guide`}>{t("Guide")}</Button>
                                                <Button variant="soft" size="sm" onClick={e => edit(s.id, e.currentTarget as HTMLElement)}>{t("Edit")}</Button>
                                            </div>
                                            <IntensityBar session={s} pace={recentPace(s.sport, logs)} />
                                            <StepList session={s} bounds={bounds} />
                                            <CardioSessionFuel sport={s.sport} seconds={totals(s, recentPace(s.sport, logs)).seconds} sessionId={s.id} />
                                        </li>
                                    ))}
                                </ul>
                            )}
                </Card>
                <Card as="section" aria-label={t("Quick log")}>
                    <CardHeader title={t("Quick log")} />
                    <QuickLog onSave={async s => upsert((await saveOrQueue(s)).session)} />
                </Card>
            </div>
            {editing && (
                <SessionEditor session={sessions?.find(s => s.id === editing) ?? null} anchor={anchor} onClose={() => setEditing(null)}
                    onSave={async s => upsert((await saveOrQueue(s)).session)}
                    onDelete={async id => { await deleteSession(id); setSessions(list => (list ?? []).filter(x => x.id !== id)); }} />
            )}
        </div>
    );
}

export default function CardioSessionsPage() {
    return useFeature("cardio") ? <CardioSessionsContent /> : <ModuleOffPage title={t("Cardio sessions")} />;
}
