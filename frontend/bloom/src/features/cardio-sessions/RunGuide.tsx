import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import PageHeader from "../../components/ui/PageHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { listSessions, type Session, type Step } from "./api.ts";
import { cachedSession, flatten, rememberSessions, secondsLeft } from "./guide.ts";
import { formatClock } from "./stepMath.ts";
import { t } from "../../i18n/index.ts";
import "./cardio-sessions.css";

const KIND = { WarmUp: t("Warm-up"), Work: t("Work"), Recovery: t("Recovery"), CoolDown: t("Cool-down") } as const;

const targetText = (s: Step, swim: boolean) =>
    s.target === "Pace" ? `${formatClock(s.targetValue ?? 0)} ${swim ? t("/100 m") : t("/km")}`
        : s.target === "HeartRateZone" ? t("Zone {zone}", { zone: s.targetValue ?? 0 }) : "";
const lengthText = (s: Step, swim: boolean) =>
    s.endsBy === "Time" ? formatClock(s.amount) : swim ? `${s.amount} m` : `${Math.round(s.amount / 100) / 10} km`;

function Guide({ session }: { session: Session }) {
    const steps = flatten(session);
    const swim = session.sport === "Swim";
    const [index, setIndex] = useState(0);
    const [elapsed, setElapsed] = useState(0);
    const [paused, setPaused] = useState(false);
    const last = useRef(0);

    const elapsedRef = useRef(0);
    useEffect(() => {
        last.current = Date.now();
        if (paused || index >= steps.length) return;
        const id = setInterval(() => {
            const now = Date.now();
            elapsedRef.current += (now - last.current) / 1000;
            last.current = now;
            // A time step moves on by itself when it runs out.
            const left = secondsLeft(steps[index].step, elapsedRef.current);
            if (left === 0) { elapsedRef.current = 0; setIndex(i => i + 1); }
            setElapsed(elapsedRef.current);
        }, 250);
        return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- steps comes from the session, which never changes under the guide
    }, [paused, index]);

    const current = steps[index];
    const next = steps[index + 1];
    const left = current ? secondsLeft(current.step, elapsed) : null;
    const advance = () => { elapsedRef.current = 0; setElapsed(0); setIndex(i => i + 1); };

    if (!current) {
        return (
            <div className="cs-guide" role="status">
                <p className="cs-guide-done">{t("Done!")}</p>
                <Button variant="primary" to="/cardio-sessions">{t("Back to sessions")}</Button>
            </div>
        );
    }
    const target = targetText(current.step, swim);
    return (
        <div className="cs-guide">
            <p className="cs-guide-kind">
                {KIND[current.step.kind]}
                {current.reps > 1 && ` · ${t("Rep {n} of {total}", { n: current.rep, total: current.reps })}`}
            </p>
            <p className="cs-guide-timer" aria-live="off">{formatClock(left ?? elapsed)}</p>
            <p className="cs-guide-target">
                {left === null ? t("{length}: tap next when you're there", { length: lengthText(current.step, swim) }) : target}
                {left === null && target && ` · ${target}`}
            </p>
            {next && <p className="cs-muted">{t("Next: {step}", { step: `${KIND[next.step.kind]} ${lengthText(next.step, swim)}` })}</p>}
            <div className="cs-guide-actions">
                <Button variant="primary" onClick={advance}>{t("Next")}</Button>
                <Button variant="soft" onClick={() => setPaused(p => !p)}>{paused ? t("Resume") : t("Pause")}</Button>
            </div>
        </div>
    );
}

function RunGuideContent() {
    const { id = "" } = useParams();
    const [session, setSession] = useState<Session | null | undefined>(() => cachedSession(id) ?? undefined);

    useEffect(() => {
        listSessions().then(list => { rememberSessions(list); setSession(list.find(s => s.id === id) ?? null); },
            () => setSession(s => s ?? null));
    }, [id]);

    return (
        <div className="cs-page">
            <PageHeader title={session?.name ?? t("Run guide")} subtitle={t("The current step and a timer")}
                actions={<Button variant="soft" to="/cardio-sessions">{t("Back to sessions")}</Button>} />
            {session ? <Guide key={session.id} session={session} />
                : session === null ? <p role="alert">{t("Couldn't load this session.")}</p> : null}
        </div>
    );
}

export default function RunGuidePage() {
    return useFeature("cardio") ? <RunGuideContent /> : <ModuleOffPage title={t("Run guide")} />;
}
