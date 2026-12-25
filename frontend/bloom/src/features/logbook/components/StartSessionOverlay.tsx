import EmptyState from "../../../components/ui/EmptyState.tsx";
import { useEffect, useState } from "react";
import { getTemplates } from "../../templates/api.ts";
import type { WorkoutTemplate } from "../../templates/api.ts";
import type { LoggedWorkout } from "../api.ts";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import UiButton from "../../../components/ui/Button.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { Pencil, Plus } from "../../../components/icons/index.tsx";
import {t, tn} from "../../../i18n/index.ts";

interface StartSessionOverlayProps {
    draft: LoggedWorkout | null;
    onFromTemplate: (template: WorkoutTemplate) => void;
    onBlank: () => void;
    onResumeDraft: () => void;
    onClose: () => void;
}

function StartSessionOverlay({ draft, onFromTemplate, onBlank, onResumeDraft, onClose }: StartSessionOverlayProps) {
    const [templates, setTemplates] = useState<WorkoutTemplate[] | null>(null);

    useEffect(() => {
        getTemplates().then(setTemplates).catch(() => setTemplates([]));
    }, []);

    const draftSets = draft?.exercises.reduce((n, e) => n + e.sets.length, 0) ?? 0;

    return (
        <Overlay title={t("Log a workout")} onClose={onClose}>
            <div className="start-session-content">
                {draft && (
                    <button type="button" className="start-session-draft" onClick={onResumeDraft}>
                        <span className="ui-kind plain" aria-hidden><Pencil size={18} /></span>
                        <span>
                            <span className="start-session-card-name">{t("Continue draft")}{draft.name ? `: ${draft.name}` : ""}</span>
                            {draft.exercises.length > 0 && (
                                <span className="start-session-card-meta">
                                    {(draft.exercises.length === 1 ? t("{count} exercise", { count: draft.exercises.length }) : t("{count} exercises", { count: draft.exercises.length }))}{" · "}{(draftSets === 1 ? t("{draftSets} set", { draftSets }) : t("{draftSets} sets", { draftSets }))}
                                </span>
                            )}
                        </span>
                    </button>
                )}
                <UiButton variant="soft" block icon={<Plus aria-hidden />} onClick={onBlank}>{t("Empty workout")}</UiButton>
                <p className="start-session-label">{t("From a template")}</p>
                {templates === null ? (
                    <div className="start-session-grid">
                        {[0, 1, 2].map(i => <Skeleton key={i} height="3.6rem" radius="var(--radius-lg)" />)}
                    </div>
                ) : templates.length > 0 ? (
                    <div className="start-session-grid">
                        {templates.map(entry => (
                            <button key={entry.id} className="start-session-card" onClick={() => onFromTemplate(entry)}>
                                <span className="start-session-card-name">{entry.name}</span>
                                <span className="start-session-card-meta">
                                    {tn(entry.exercises.length, "{count} exercise", "{count} exercises")}
                                </span>
                            </button>
                        ))}
                    </div>
                ) : (
                    <EmptyState ghost="rows">{t("No templates yet")}</EmptyState>
                )}
            </div>
        </Overlay>
    );
}

export default StartSessionOverlay;
