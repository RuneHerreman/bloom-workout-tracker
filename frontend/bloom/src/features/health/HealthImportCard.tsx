import { useRef, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import type { ApiError } from "../../assets/js/data/apiClient.ts";
import { forgetSeries } from "../insights/api.ts";
import { ARCHIVES, removeHealthArchiveData, uploadHealthArchive } from "./imports.ts";
import {t} from "../../i18n/index.ts";

/** History from an export file, and taking it out again. */
function HealthImportCard() {
    const { preferences } = usePreferences();
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
    const [confirm, setConfirm] = useState<string | null>(null);
    if (!preferences.modules.healthData) return null;

    async function run(work: () => Promise<string>) {
        setBusy(true);
        setMessage(null);
        setConfirm(null);
        try {
            const text = await work();
            forgetSeries();
            setMessage({ text });
        } catch (e) {
            setMessage({ text: (e as ApiError).error ?? t("Something went wrong. Try again."), error: true });
        }
        setBusy(false);
    }

    const upload = (file: File) => run(async () => {
        const r = await uploadHealthArchive(file);
        return t("{displayName}: {steps} days of steps, {sleep} sleeps, {heart} days of heart data, {body} weigh-ins added or updated.", { displayName: r.displayName, steps: r.steps, sleep: r.sleep, heart: r.heart, body: r.body });
    });

    return (
        <Card as="section" className="profile-section" id="health-files">
            <CardHeader title={t("Health history from a file")} />
            <div className="settings-rows">
                <SettingRow label={t("Upload a zip")} hint={t("Apple Health export.zip or Google Takeout.")} control={() =>
                    <Button variant="soft" size="sm" disabled={busy} onClick={() => input.current?.click()}>
                        {busy ? t("Working…") : t("Choose file")}
                    </Button>} />
                {ARCHIVES.map(a => (
                    <SettingRow key={a.source} label={t("{label} data", { label: a.label })} control={() =>
                        <Button variant={confirm === a.source ? "danger" : "danger-ghost"} size="sm" disabled={busy}
                            onClick={() => confirm === a.source
                                ? void run(async () => t("Removed {removed} records.", { removed: (await removeHealthArchiveData(a.source)).removed }))
                                : setConfirm(a.source)}>
                            {confirm === a.source ? t("Confirm removal") : t("Remove")}
                        </Button>} />
                ))}
            </div>
            <input ref={input} type="file" accept=".zip,application/zip" hidden aria-label={t("Health export zip")}
                onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file); }} />
            {message && <p className={`ui-field-hint${message.error ? " error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
        </Card>
    );
}

export default HealthImportCard;
