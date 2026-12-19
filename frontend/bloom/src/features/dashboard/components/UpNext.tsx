import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Play as PlayIcon } from "../../../components/icons/index.tsx";
import MoreLink from "../../../components/ui/MoreLink.tsx";
import Button from "../../../components/ui/Button.tsx";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import type { UpNextData, UpNextMuscle } from "../../templates/api.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

function sinceLastDone(iso: string | null): string {
    if (!iso) return t("Not done yet");
    return t("Last {value}", { value: new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short" }) });
}

const MAX_NAMED = 3;

/** Whole hours from now until `iso`, at least 1 (a cached answer can be older than its own wait). */
function hoursUntil(iso: string, now: number): number {
    return Math.max(1, Math.ceil((new Date(iso).getTime() - now) / 3_600_000));
}

/** The template's muscles, most sets first, as quiet tags after a label: "Rested  Quads  Glutes  +8". */
function MuscleTags({ label, muscles, recovering }: { label: string; muscles: UpNextMuscle[]; recovering?: boolean }) {
    const more = muscles.length - MAX_NAMED;
    return (
        <p className="up-next-rested">
            <span className="up-next-rested-label">{label}</span>
            {muscles.slice(0, MAX_NAMED).map(m => <span key={m.muscle} className={`up-next-tag${recovering ? " recovering" : ""}`}>{m.muscle}</span>)}
            {more > 0 && <span className="up-next-tag more">+{more}</span>}
        </p>
    );
}

/**
 * The Today card's workout, worked out on the server (#300): the template whose muscles are rested, in the order you rotate
 * through them; when none is, the most rested one and when its muscles are ready.
 */
function UpNext({ next, hasTemplates }: { next: UpNextData | null; hasTemplates: boolean }) {
    const navigate = useNavigate();
    const science = useFeature("trainingScience");
    const [now] = useState(() => Date.now());
    if (!science) return null;

    if (!next) {
        return (
            <div className="up-next-empty">
                <p>{hasTemplates ? t("Add exercises to a template to get a suggestion.") : t("Save your usual workouts as templates and Bloom suggests the one you're most rested for.")}</p>
                <MoreLink to="/templates">{t("Go to templates")}</MoreLink>
            </div>
        );
    }
    // An answer kept from earlier (offline) may have reached its ready time by now.
    const waiting = !next.ready && next.readyAt && new Date(next.readyAt).getTime() > now ? next.readyAt : null;
    const rested = waiting ? next.rested : [...next.rested, ...next.recovering].sort((a, b) => b.sets - a.sets);
    return (
        <section className="up-next" aria-label={t("Up next")}>
            <p className="up-next-label">{t("Up next")}</p>
            <div className="up-next-head">
                <div className="up-next-title">
                    <p className="up-next-name">{next.name}</p>
                    <p className="up-next-meta">{t("{count} exercises · {value}", { count: next.exercises, value: sinceLastDone(next.lastDone) })}</p>
                </div>
                <Button variant="primary" icon={<PlayIcon aria-hidden />}
                    onClick={() => navigate("/logbook", { state: { startTemplateId: next.templateId } })}>{t("Start")}</Button>
            </div>
            {waiting
                ? <MuscleTags label={t("Ready in {hours} h", { hours: hoursUntil(waiting, now) })} muscles={next.recovering} recovering />
                : rested.length > 0 && <MuscleTags label={t("Rested")} muscles={rested} />}
        </section>
    );
}

export default UpNext;
