import { X, AlertTriangle } from "../../components/icons/index.tsx";
import {t} from "../../i18n/index.ts";

interface DeleteAccountDialogProps {
    showDeleteConfirm: boolean;
    deleteConfirmText: string;
    setShowDeleteConfirm: (v: boolean) => void;
    setDeleteConfirmText: (v: string) => void;
    handleDeleteAccount: () => void;
}

function DeleteAccountDialog({
    showDeleteConfirm, deleteConfirmText,
    setShowDeleteConfirm, setDeleteConfirmText,
    handleDeleteAccount,
}: DeleteAccountDialogProps) {
    // Back (the phone gesture) closes it instead of leaving the page.
    if (!showDeleteConfirm) return null;

    const canDelete = deleteConfirmText === "DELETE";

    return (
        <div className="dialog-overlay" onClick={() => setShowDeleteConfirm(false)} role="dialog" aria-label={t("Delete account confirmation")}>
            <div className="dialog-content">
                <div className="dialog-header">
                    <span className="dialog-title">{t("Delete account")}</span>
                    <button className="dialog-close" onClick={() => setShowDeleteConfirm(false)} aria-label={t("Close")}><X size={14} /></button>
                </div>
                <div className="dialog-body">
                    <p className="dialog-message">
                        <AlertTriangle size={18} className="dialog-alert-icon" />
                        {t("This action cannot be undone.")}
                    </p>
                    <p>{t("Type")}{" "}<strong>{t("DELETE")}</strong>{" "}{t("to confirm.")}</p>
                    <div className="profile-field">
                        <input
                            type="text"
                            value={deleteConfirmText}
                            onChange={e => setDeleteConfirmText(e.target.value)}
                            placeholder={t("Type DELETE")}
                            className={deleteConfirmText !== "DELETE" && deleteConfirmText.length > 0 ? "input-error" : ""}
                        />
                    </div>
                </div>
                <div className="dialog-footer">
                    <button className="button-component" onClick={() => setShowDeleteConfirm(false)}>{t("Cancel")}</button>
                    <button className="button-component red" onClick={handleDeleteAccount} disabled={!canDelete}>
                        {t("Delete account")}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default DeleteAccountDialog;
