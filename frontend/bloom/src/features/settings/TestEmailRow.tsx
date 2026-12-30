import { useState } from "react";
import { Mail } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import { sendTestEmail } from "./api.ts";
import SettingRow from "../../components/ui/SettingRow.tsx";
import {t} from "../../i18n/index.ts";

/**
 * Proves the host's SMTP settings work by mailing a short message to your own address. Not a setting, so it has no
 * toggle: it only sends when pressed. When the instance has no mail server the server says so and it shows here.
 */
function TestEmailRow() {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sentTo, setSentTo] = useState<string | null>(null);

    async function send() {
        setBusy(true);
        setError(null);
        setSentTo(null);
        try {
            setSentTo((await sendTestEmail()).recipient);
        } catch (e) {
            setError((e as { error?: string } | null)?.error ?? t("Couldn't send the test email. Try again."));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <SettingRow label={t("Test email")} control={<Button size="sm" variant="secondary" icon={<Mail aria-hidden />} busy={busy} onClick={send}>{t("Send")}</Button>} />
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
            {sentTo && <p className="ui-field-hint" role="status">{t("Sent to {sentTo}. It should arrive within a minute.", { sentTo })}</p>}
        </>
    );
}

export default TestEmailRow;
