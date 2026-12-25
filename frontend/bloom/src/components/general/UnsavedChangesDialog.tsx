import Button from "../ui/Button.tsx";
import SheetActions from "../ui/SheetActions.tsx";
import Overlay from "./OverlayComponent.tsx";
import {t} from "../../i18n/index.ts";

interface UnsavedChangesDialogProps {
    name: string;
    date?: string;
    saving: boolean;
    onSave: () => void;
    onDiscard: () => void;
    onCancel: () => void;
}

function UnsavedChangesDialog({ name, date, saving, onSave, onDiscard, onCancel }: UnsavedChangesDialogProps) {
    const label = date ? `${name}, ${date}` : name;

    return (
        <Overlay title={t("Unsaved changes")} onClose={onCancel}>
            <div className="unsaved-dialog">
                <p className="unsaved-dialog-body">
                    {t("You have unsaved changes for")}{" "}<strong>{label}</strong>
                </p>
                <SheetActions>
                    <Button variant="ghost" onClick={onDiscard}>{t("I don't care")}</Button>
                    <Button variant="primary" busy={saving} onClick={onSave}>{t("Save")}</Button>
                </SheetActions>
            </div>
        </Overlay>
    );
}

export default UnsavedChangesDialog;
