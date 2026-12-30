import { SkeletonText } from "../../components/general/Skeleton.tsx";
import { useEffect, useState } from "react";
import { Play as PlayIcon } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Menu, { type MenuAction } from "../../components/ui/Menu.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import { getSessionPlan, peekSessionPlan, type GetSessionPlanOutput } from "../templates/api.ts";
import SessionFuelCard from "../cardio-fuel/SessionFuelCard.tsx";
import SessionPlanList from "./SessionPlanList.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { useInjuryFlags } from "../injuries/useInjuryFlags.ts";
import { t } from "../../i18n/index.ts";

interface DayPlanSheetProps {
    templateId: string;
    name: string;
    /** The day, yyyy-MM-dd: the program's week for that day decides the sets. */
    date: string;
    /** "Tuesday · Week 3": under the title. */
    subtitle: string;
    /** Move, skip or put back; empty when the day is done. */
    moves: MenuAction[];
    /** Null when the day is done (nothing to start). */
    onStart: (() => void) | null;
    onLogPlanned: ((plan: GetSessionPlanOutput) => Promise<void>) | null;
    onClose: () => void;
}

/**
 * A program day, set by set (#89): what to lift that day, to start it, log it as planned, or move it. A dialog, not an
 * anchored popover: a whole session is something to read, not a quick pick.
 */
function DayPlanSheet({ templateId, name, date, subtitle, moves, onStart, onLogPlanned, onClose }: DayPlanSheetProps) {
    const [plan, setPlan] = useState<GetSessionPlanOutput | null>(() => peekSessionPlan(templateId, date) ?? null);
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        let live = true;
        getSessionPlan(templateId, date).then(p => { if (live) setPlan(p); }, () => { if (live) setFailed(true); });
        return () => { live = false; };
    }, [templateId, date]);

    const injuries = useInjuryFlags(plan?.exercises.map(e => e.exerciseId) ?? [], date);
    // Logging it as planned needs a weight for every set that takes one: else it would save 0 kg.
    const complete = !!plan?.weights && plan.exercises.every(e => e.missing == null);

    return (
        <Overlay title={name} subtitle={subtitle} onClose={onClose}>
            <div className="plan-sheet">
                <SessionFuelCard templateId={templateId} />
                {plan ? <SessionPlanList plan={plan} injuries={injuries} />
                    : failed ? <p className="program-muted">{t("Can't load the sets right now.")}</p>
                    : <div role="status" aria-label={t("Loading")}><SkeletonText lines={5} /></div>}
                {(onStart || moves.length > 0) && (
                    <SheetActions className="plan-sheet-actions">
                        {moves.length > 0 && <Menu label={t("Move or skip {name}", { name })} actions={moves} />}
                        {onLogPlanned && plan && complete && (
                            <Button busy={saving} disabled={saving} onClick={async () => {
                                setSaving(true);
                                try { await onLogPlanned(plan); } finally { setSaving(false); }
                            }}>{t("Log as planned")}</Button>
                        )}
                        {onStart && <Button variant="primary" icon={<PlayIcon aria-hidden />} onClick={onStart}>{t("Start")}</Button>}
                    </SheetActions>
                )}
            </div>
        </Overlay>
    );
}

export default DayPlanSheet;
