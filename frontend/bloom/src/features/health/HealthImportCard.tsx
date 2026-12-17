import { useRef, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import type { ApiError } from "../../assets/js/data/apiClient.ts";
import { forgetSeries } from "../insights/api.ts";
import { ARCHIVES, removeHealthArchiveData, uploadHealthArchive } from "./imports.ts";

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
            setMessage({ text: (e as ApiError).error ?? "Something went wrong. Try again.", error: true });
        }
        setBusy(false);
    }

    const upload = (file: File) => run(async () => {
        const r = await uploadHealthArchive(file);
        return `${r.displayName}: ${r.steps} days of steps, ${r.sleep} sleeps, ${r.heart} days of heart data, ${r.body} weigh-ins added or updated.`;
    });

    return (
        <Card as="section" className="profile-section" id="health-files">
            <CardHeader title="Health history from a file" />
            <div className="settings-rows">
                <SettingRow label="Upload a zip" hint="Apple Health export.zip or Google Takeout." control={() =>
                    <Button variant="soft" size="sm" disabled={busy} onClick={() => input.current?.click()}>
                        {busy ? "Working…" : "Choose file"}
                    </Button>} />
                {ARCHIVES.map(a => (
                    <SettingRow key={a.source} label={`${a.label} data`} control={() =>
                        <Button variant={confirm === a.source ? "danger" : "danger-ghost"} size="sm" disabled={busy}
                            onClick={() => confirm === a.source
                                ? void run(async () => `Removed ${(await removeHealthArchiveData(a.source)).removed} records.`)
                                : setConfirm(a.source)}>
                            {confirm === a.source ? "Confirm removal" : "Remove"}
                        </Button>} />
                ))}
            </div>
            <input ref={input} type="file" accept=".zip,application/zip" hidden aria-label="Health export zip"
                onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file); }} />
            {message && <p className={`ui-field-hint${message.error ? " error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
        </Card>
    );
}

export default HealthImportCard;
