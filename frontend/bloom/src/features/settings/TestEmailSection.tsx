import { useState } from "react";
import { Mail } from "lucide-react";
import Button from "../../components/general/ButtonComponent.tsx";
import { sendTestEmail } from "./api.ts";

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
            setError((e as { error?: string } | null)?.error ?? "Couldn't send the test email. Try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="profile-section" id="test-email">
            <div className="profile-section-head">
                <h2 className="profile-section-title">Email</h2>
                <p className="profile-section-desc">Check that Bloom can reach your inbox.</p>
            </div>
            {error && <div className="error-banner" role="alert">{error}</div>}
            <div className="profile-toggle-row">
                <div className="profile-toggle-text">
                    <span className="profile-toggle-label">Test email</span>
                    <span className="profile-toggle-hint">Sends a short message to the address on your account.</span>
                </div>
                <Button text={busy ? "Sending…" : "Send test email"} style="white" icon={<Mail size={14} />} disabled={busy} onClick={send} />
            </div>
            {sentTo && <p className="strava-import-success" role="status">Sent to {sentTo}. It should arrive within a minute.</p>}
        </section>
    );
}

export default TestEmailSection;
