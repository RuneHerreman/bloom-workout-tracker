import Button from "../../components/ui/Button.tsx";
import { Save } from "../../components/icons/index.tsx";
import { t } from "../../i18n/index.ts";

export interface SaveActionsProps {
    /** Something on your account or body isn't saved yet: both save together. */
    dirty: boolean;
    saving: boolean;
    saved: boolean;
    error: string | null;
    onSave: () => void;
    onDiscard: () => void;
}

/** The foot of a card with fields. Save is always there, so the cards below don't move when you start typing. */
function SaveActions({ dirty, saving, saved, error, onSave, onDiscard }: SaveActionsProps) {
    return (
        <div className="profile-form-actions">
            {error && <p className="ui-note-error" role="alert">{error}</p>}
            {saved && !dirty && <span className="profile-ok" role="status">{t("Saved")}</span>}
            {dirty && <Button variant="ghost" onClick={onDiscard} disabled={saving}>{t("Discard")}</Button>}
            <Button variant={dirty ? "primary" : "secondary"} icon={<Save aria-hidden />} busy={saving} disabled={!dirty} onClick={onSave}>{t("Save")}</Button>
        </div>
    );
}

export default SaveActions;
