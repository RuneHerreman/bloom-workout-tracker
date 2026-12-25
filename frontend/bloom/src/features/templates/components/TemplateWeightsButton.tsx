import { SkeletonRows } from "../../../components/general/Skeleton.tsx";
import { useEffect, useRef, useState } from "react";
import { Dumbbell } from "../../../components/icons/index.tsx";
import UiButton from "../../../components/ui/Button.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import { localToday } from "../../body/api.ts";
import SessionPlanList from "../../programs/SessionPlanList.tsx";
import { getSessionPlan, peekSessionPlan, type GetSessionPlanOutput } from "../api.ts";
import { t } from "../../../i18n/index.ts";

/** "Weights" on a template (#89, behind Feedback → Weights on templates): today's sets with the weight for each. */
function TemplateWeightsButton({ templateId, name }: { templateId: string; name: string }) {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    return (
        <>
            <UiButton ref={anchor} icon={<Dumbbell aria-hidden />} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>{t("Weights")}</UiButton>
            {open && (
                <Overlay title={name} subtitle={t("Today")} onClose={() => { setOpen(false); anchor.current?.focus(); }}>
                    <TodaysPlan templateId={templateId} />
                </Overlay>
            )}
        </>
    );
}

function TodaysPlan({ templateId }: { templateId: string }) {
    const today = localToday();
    const [plan, setPlan] = useState<GetSessionPlanOutput | null>(() => peekSessionPlan(templateId, today) ?? null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let live = true;
        getSessionPlan(templateId, today).then(p => { if (live) setPlan(p); }, () => { if (live) setFailed(true); });
        return () => { live = false; };
    }, [templateId, today]);
    return plan ? <SessionPlanList plan={plan} />
        : failed ? <p className="program-muted">{t("Can't load the sets right now.")}</p>
            : <SkeletonRows count={3} height="3rem" label={t("Loading")} />;
}

export default TemplateWeightsButton;
