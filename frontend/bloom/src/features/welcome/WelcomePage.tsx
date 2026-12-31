import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, Dumbbell, Moon, Run, Upload, Utensils } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { SkeletonRows } from "../../components/general/Skeleton.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import AuthShell from "../auth/components/AuthShell.tsx";
import { patchMe } from "../auth/api.ts";
import GoogleHealthCard from "../profile/GoogleHealthCard.tsx";
import IntervalsIcuCard from "../profile/IntervalsIcuCard.tsx";
import StravaCard from "../profile/StravaCard.tsx";
import { TRACKS, modulesFor, trains, type Track } from "./tracks.ts";
import { midway } from "./midway.ts";
import { useApps } from "./useApps.ts";
import { NOTHING_YET } from "../dashboard/filled.ts";
import { readLast, writeLast } from "../../utils/lastSeen.ts";
import "../profile/profile.css";
import "./welcome.css";
import { t, tn } from "../../i18n/index.ts";

type Step = "track" | "days" | "connect";
const ICONS = { strength: Dumbbell, cardio: Run, food: Utensils, health: Moon } as const;
const DAYS = [1, 2, 3, 4, 5, 6, 7];

/** The questions after making an account, one per screen. All of them can be skipped and changed later. */
function WelcomePage() {
    const navigate = useNavigate();
    const { preferences: { modules }, update } = usePreferences();
    const [params] = useSearchParams();
    const asked = params.get("step");
    const step: Step = asked === "days" || asked === "connect" ? asked : "track";
    const [picked, setPicked] = useState<ReadonlySet<Track>>(new Set());
    const [days, setDays] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { apps, load } = useApps(step !== "track");

    // The account was the first screen. Someone who doesn't train isn't asked how often.
    const steps: Step[] = trains(modules) ? ["track", "days", "connect"] : ["track", "connect"];
    const at = Math.max(0, steps.indexOf(step));
    const go = (to: Step) => { setError(null); navigate(`/welcome?step=${to}`); };

    // Leaving for an app's sign-in page skips the cleanup, so only that way back leads here.
    useEffect(() => {
        midway.set(step === "connect");
        return () => midway.set(false);
    }, [step]);

    function finish(to = "/dashboard") {
        midway.set(false);
        // Nothing is logged yet: the first dashboard needs no placeholders for cards that won't come.
        if (readLast("dashboard-facts") === undefined) writeLast("dashboard-facts", NOTHING_YET);
        navigate(to, { replace: true });
    }

    /** Saves this screen's answer, then goes on. */
    async function save(write: () => Promise<void>, next: Step) {
        setBusy(true);
        setError(null);
        try {
            await write();
            if (next === "connect") await load();
            go(next);
        } catch (e) {
            setError((e as { error?: string })?.error ?? t("Couldn't save, try again."));
        } finally {
            setBusy(false);
        }
    }

    const saveTracks = () => {
        const next = modulesFor(picked);
        return save(() => update({ modules: next }), next.programs ? "days" : "connect");
    };
    const toggle = (track: Track) => setPicked(prev => {
        const next = new Set(prev);
        if (!next.delete(track)) next.add(track);
        return next;
    });

    const shell = { at: at + 2, of: steps.length + 1, onBack: at > 0 ? () => go(steps[at - 1]) : undefined };
    const failed = error && <p className="ui-field-hint error" role="alert">{error}</p>;

    if (step === "track") return (
        <AuthShell title={t("What do you want to track?")} step={shell}>
            <div className="welcome-tracks" role="group" aria-label={t("What do you want to track?")}>
                {TRACKS.map(({ value, label }) => {
                    const Icon = ICONS[value];
                    return (
                        <button key={value} type="button" className="welcome-track" aria-pressed={picked.has(value)} onClick={() => toggle(value)}>
                            <Icon size={20} aria-hidden /><span>{t(label)}</span>
                            <span className={`ui-menu-check${picked.has(value) ? " on" : ""}`} aria-hidden>{picked.has(value) && <Check size={12} />}</span>
                        </button>
                    );
                })}
            </div>
            {failed}
            <div className="auth-actions">
                <Button variant="primary" busy={busy} disabled={!picked.size} onClick={saveTracks}>{t("Continue")}</Button>
                <Button variant="ghost" disabled={busy} onClick={() => go(steps[1])}>{t("Skip")}</Button>
            </div>
        </AuthShell>
    );

    if (step === "days") return (
        <AuthShell title={t("How often do you want to train?")} step={shell}>
            <div className="welcome-days" role="radiogroup" aria-label={t("Training days per week")}>
                {DAYS.map(d => <button key={d} type="button" role="radio" aria-checked={days === d} className="welcome-day" onClick={() => setDays(d)}>{d}</button>)}
            </div>
            <p className="welcome-note" aria-live="polite">{days ? tn(days, "{count} day a week", "{count} days a week") : t("Days a week")}</p>
            {failed}
            <div className="auth-actions">
                <Button variant="primary" busy={busy} disabled={!days} onClick={() => save(() => patchMe({ activeDays: days! }), "connect")}>{t("Continue")}</Button>
                <Button variant="ghost" disabled={busy} onClick={() => go("connect")}>{t("Skip")}</Button>
            </div>
        </AuthShell>
    );

    return (
        <AuthShell title={t("Bring in your data")} step={shell}>
            <div className="settings-rows welcome-apps" aria-busy={!apps || undefined}>
                {!apps ? <SkeletonRows count={(modules.cardio ? 2 : 0) + (modules.healthData ? 1 : 0)} height="3.5625rem" gap="0" /> : <>
                    {modules.cardio && <StravaCard initial={apps.strava} />}
                    <GoogleHealthCard initial={apps.google} />
                    <IntervalsIcuCard initial={apps.intervals} oneWay />
                </>}
                <SettingRow icon={<span className="app-logo" aria-hidden><Upload /></span>} label={t("A file")} hint={t("From another app")}
                    control={<Button size="sm" onClick={() => finish("/import")}>{t("Import")}</Button>} />
            </div>
            <div className="auth-actions">
                <Button variant="primary" onClick={() => finish()}>{t("Done")}</Button>
            </div>
        </AuthShell>
    );
}

export default WelcomePage;
