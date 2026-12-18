import { useNavigate } from "react-router-dom";
import { Play as PlayIcon } from "../../../components/icons/index.tsx";
import MoreLink from "../../../components/ui/MoreLink.tsx";
import Button from "../../../components/ui/Button.tsx";
import { RESTED_DAYS, type MuscleRest, type UpNext as UpNextData } from "../transforms.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

function sinceLastDone(iso: string | null): string {
    if (!iso) return t("Not done yet");
    return t("Last {value}", { value: new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short" }) });
}

const MAX_NAMED = 3;

/** The template's main muscles that have had their break, as quiet tags: "Quads", "Glutes", "+8". */
function RestedTags({ muscles }: { muscles: MuscleRest[] }) {
    const more = muscles.length - MAX_NAMED;
    return (
        <p className="up-next-rested">
            <span className="up-next-rested-label">{t("Rested {RESTED_DAYS}+ days", { RESTED_DAYS })}</span>
            {muscles.slice(0, MAX_NAMED).map(m => <span key={m.muscle} className="up-next-tag">{m.muscle}</span>)}
            {more > 0 && <span className="up-next-tag more">+{more}</span>}
        </p>
    );
}

/**
 * The Today card's workout: suggests the template whose muscles have rested longest (after Fitbod-style
 * muscle recovery, kept to plain "days since trained" so it's easy to trust).
 */
function UpNext({ next, hasTemplates }: { next: UpNextData | null; hasTemplates: boolean }) {
    const navigate = useNavigate();

    if (!next) {
        return (
            <div className="up-next-empty">
                <p>{hasTemplates ? t("Add exercises to a template to get a suggestion.") : t("Save your usual workouts as templates and Bloom suggests the one you're most rested for.")}</p>
                <MoreLink to="/templates">{t("Go to templates")}</MoreLink>
            </div>
        );
    }
    return (
        <section className="up-next" aria-label={t("Up next")}>
            <p className="up-next-label">{t("Up next")}</p>
            <div className="up-next-head">
                <div className="up-next-title">
                    <p className="up-next-name">{next.template.name}</p>
                    <p className="up-next-meta">{t("{count} exercises · {value}", { count: next.template.exercises.length, value: sinceLastDone(next.lastDone) })}</p>
                </div>
                <Button variant="primary" icon={<PlayIcon aria-hidden />}
                    onClick={() => navigate("/logbook", { state: { startTemplateId: next.template.id } })}>{t("Start")}</Button>
            </div>
            {next.rested.length > 0 && <RestedTags muscles={next.rested} />}
        </section>
    );
}

export default UpNext;
