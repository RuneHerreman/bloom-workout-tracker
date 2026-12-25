import { useState } from "react";
import Overlay from "../../components/general/OverlayComponent.tsx";
import Button from "../../components/ui/Button.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import { t } from "../../i18n/index.ts";

/** Deleting the account asks you to type a word first: it can't be undone. */
function DeleteAccountDialog({ onDelete, onClose }: { onDelete: () => Promise<void>; onClose: () => void }) {
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState(false);
    const word = t("DELETE");

    return (
        <Overlay title={t("Delete account")} onClose={onClose}>
            <form className="delete-account" onSubmit={e => { e.preventDefault(); if (typed !== word || busy) return; setBusy(true); void onDelete().finally(() => setBusy(false)); }}>
                <p>{t("This action cannot be undone.")}</p>
                <Field label={`${t("Type")} ${word} ${t("to confirm.")}`}>
                    <Input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
                </Field>
                <div className="delete-account-actions">
                    <Button variant="ghost" onClick={onClose}>{t("Cancel")}</Button>
                    <Button variant="danger" type="submit" busy={busy} disabled={typed !== word}>{t("Delete account")}</Button>
                </div>
            </form>
        </Overlay>
    );
}

export default DeleteAccountDialog;
