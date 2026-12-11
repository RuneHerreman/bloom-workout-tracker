import { useNavigate } from "react-router-dom";
import { PlayIcon } from "lucide-react";
import MoreLink from "../../../components/general/MoreLink.tsx";
import Button from "../../../components/general/ButtonComponent.tsx";
import { RESTED_DAYS, type MuscleRest, type UpNext as UpNextData } from "../transforms.ts";

function sinceLastDone(iso: string | null): string {
    if (!iso) return "not logged yet";
    return `last done ${new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

const MAX_NAMED = 2;

/** "Glutes, quads +3 rested": the template's main muscles that have had their break. */
function restedLine(muscles: MuscleRest[]): string {
    const named = muscles.slice(0, MAX_NAMED).map((m, i) => (i ? m.muscle.toLowerCase() : m.muscle)).join(", ");
    const more = muscles.length - MAX_NAMED;
    return `${named}${more > 0 ? ` +${more}` : ""} rested ${RESTED_DAYS}+ days`;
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
                <p>{hasTemplates ? "Add exercises to a template to get a suggestion." : "Save your usual workouts as templates and Bloom suggests the one you're most rested for."}</p>
                <MoreLink to="/templates">Go to templates</MoreLink>
            </div>
        );
    }
    return (
        <section className="up-next" aria-label="Up next">
            <div className="up-next-head">
                <div>
                    <p className="up-next-label">Up next</p>
                    <p className="up-next-name">{next.template.name}</p>
                    <p className="up-next-meta">{next.template.exercises.length} exercises · {sinceLastDone(next.lastDone)}</p>
                    {next.rested.length > 0 && <p className="up-next-meta">{restedLine(next.rested)}</p>}
                </div>
                <Button
                    text="Start"
                    icon={<PlayIcon size={14} />}
                    style="green"
                    onClick={() => navigate("/logbook", { state: { startTemplateId: next.template.id } })}
                />
            </div>
        </section>
    );
}

export default UpNext;
