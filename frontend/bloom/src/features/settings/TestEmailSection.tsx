import { useState } from "react";
import { Mail } from "../../components/icons/index.tsx";
import Button from "../../components/general/ButtonComponent.tsx";
import { sendTestEmail } from "./api.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import {t} from "../../i18n/index.ts";

/**
 * Proves the host's SMTP settings work by mailing a short message to your own address. Not a setting, so it has no
 * toggle: it only sends when pressed. When the instance has no mail server the server says so and it shows here.
 */
function TestEmailSection() {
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
        <Card as="section" className="profile-section" id="test-email">
            <CardHeader title={t("Email")} subtitle={t("Check that Bloom can reach your inbox.")} />
            {error && <div className="error-banner" role="alert">{error}</div>}
            <div className="profile-toggle-row">
                <div className="profile-toggle-text">
                    <span className="profile-toggle-label">{t("Test email")}</span>
                    <span className="profile-toggle-hint">{t("Sends a short message to the address on your account.")}</span>
                </div>
                <Button text={busy ? t("Sending…") : t("Send test email")} style="white" icon={<Mail size={14} />} disabled={busy} onClick={send} />
            </div>
            {sentTo && <p className="strava-import-success" role="status">{t("Sent to {sentTo}. It should arrive within a minute.", { sentTo })}</p>}
        </Card>
    );
}

export default TestEmailSection;
