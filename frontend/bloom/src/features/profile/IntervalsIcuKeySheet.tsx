import { useState, type FormEvent, type RefObject } from "react";
import Button from "../../components/ui/Button.tsx";
import Field from "../../components/ui/Field.tsx";
import PasswordInput from "../../components/ui/PasswordInput.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { connectIntervalsIcuWithKey } from "../intervals-icu/api.ts";
import { t } from "../../i18n/index.ts";

/** Connects intervals.icu with the person's own API key. Bloom tries the key before it keeps it. */
function IntervalsIcuKeySheet({ anchor, onConnected, onClose }: {
    anchor: RefObject<HTMLElement | null>;
    onConnected: () => void;
    onClose: () => void;
}) {
    const [key, setKey] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (busy || !key.trim()) return;
        setBusy(true);
        setError(null);
        try {
            await connectIntervalsIcuWithKey(key.trim());
            onConnected();
        } catch (err) {
            setError((err as { status?: number })?.status === 400 ? t("intervals.icu didn't accept that key.") : t("Couldn't reach intervals.icu. Try again."));
            setBusy(false);
        }
    }

    return (
        <Sheet title={t("Connect intervals.icu")} anchor={anchor} width={20} onClose={onClose}>
            <form className="profile-form" onSubmit={submit}>
                <Field label={t("API key")} hint={t("At intervals.icu: Settings, Developer Settings.")} error={error} long>
                    <PasswordInput name="intervals-icu-key" autoComplete="off" spellCheck={false} maxLength={200} value={key} onChange={e => setKey(e.target.value)} />
                </Field>
                <SheetActions>
                    <Button variant="primary" type="submit" busy={busy} disabled={!key.trim()}>{t("Connect")}</Button>
                </SheetActions>
            </form>
        </Sheet>
    );
}

export default IntervalsIcuKeySheet;
