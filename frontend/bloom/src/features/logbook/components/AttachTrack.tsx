import { useRef, useState, type ChangeEvent } from "react";
import Button from "../../../components/ui/Button.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import SheetActions from "../../../components/ui/SheetActions.tsx";
import ListCard, { ListCardItem } from "../../../components/ui/ListCard.tsx";
import { Upload } from "../../../components/icons/index.tsx";
import { useToast } from "../../../context/ToastContext.tsx";
import { locale, t } from "../../../i18n/index.ts";
import { parseGpx, type GpxStats } from "../gpxUtils.ts";
import { addTrackFile, isPacked, readTrackFile, trackFileError, type FitSummary, type TrackFileLog } from "../trackFile.ts";

interface AttachTrackProps {
    /** The saved log it is on; left out for a draft. */
    activityId?: string;
    onAttach: (file: string, stats: GpxStats, startedAt?: string) => void;
    /** Shows another log; `changed` when the file was just put on it. */
    onOpenLog?: (id: string, changed: boolean) => void;
}

/** "Attach file" on a cardio exercise. A FIT file that is logged already goes to that log instead, if you want. */
function AttachTrack({ activityId, onAttach, onOpenLog }: AttachTrackProps) {
    const { showToast } = useToast();
    const inputRef = useRef<HTMLInputElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const [busy, setBusy] = useState(false);
    const [found, setFound] = useState<{ file: string; summary: FitSummary; log: TrackFileLog } | null>(null);

    async function take(file: File) {
        setBusy(true);
        try {
            if (!await isPacked(file)) {
                const xml = await file.text();
                const stats = parseGpx(xml);
                if (stats) onAttach(xml, stats);
                else showToast({ message: trackFileError(null) });
                return;
            }
            const { file: stored, summary, logs } = await readTrackFile(file);
            // On a saved log the choice is made: only say so when the activity has its file somewhere else already.
            const log = logs.find(l => l.workoutId !== activityId && (!activityId || !l.canAdd));
            if (log && onOpenLog) setFound({ file: stored, summary, log });
            else onAttach(stored, summary, summary.startedAt);
        } catch (e) {
            showToast({ message: trackFileError(e) });
        } finally { setBusy(false); }
    }

    function handleFile(e: ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void take(file);
    }

    async function addThere() {
        if (!found) return;
        setBusy(true);
        try {
            await addTrackFile(found.log.workoutId, found.file);
            setFound(null);
            onOpenLog?.(found.log.workoutId, true);
            showToast({ message: t("File added to {name}", { name: found.log.name }) });
        } catch (e) { showToast({ message: trackFileError(e) }); } finally { setBusy(false); }
    }

    return (
        <>
            <input ref={inputRef} type="file" accept=".gpx,.tcx,.fit,.gz,.zip" hidden onChange={handleFile} />
            <Button ref={buttonRef} variant="ghost" icon={<Upload size={14} />} busy={busy && !found}
                title={t("GPX, TCX or FIT, from a watch or bike computer")} onClick={() => inputRef.current?.click()}>{t("Attach file")}</Button>
            {found && (
                <Sheet title={t("Already logged?")} anchor={buttonRef} width={22} onClose={() => setFound(null)}>
                    <div className="attach-found">
                        <p className="ui-sheet-body">{found.log.sameFile ? t("This file is already on this log.") : found.log.canAdd ? t("Put the file on this log, so it isn’t logged twice.") : t("This log is from the same time and already has a file.")}</p>
                        <ListCard>
                            <ListCardItem trailing={<span className="ui-row-value">{new Date(found.log.loggedAt).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}>
                                <span className="ui-row-title">{found.log.name}</span>
                            </ListCardItem>
                        </ListCard>
                        <SheetActions>
                            {!found.log.sameFile && (
                                <Button variant="ghost" onClick={() => { setFound(null); onAttach(found.file, found.summary, found.summary.startedAt); }}>{t("Keep it here")}</Button>
                            )}
                            {found.log.canAdd
                                ? <Button variant="primary" busy={busy} onClick={() => void addThere()}>{t("Add to that log")}</Button>
                                : <Button variant="primary" onClick={() => { setFound(null); onOpenLog?.(found.log.workoutId, false); }}>{t("Open log")}</Button>}
                        </SheetActions>
                    </div>
                </Sheet>
            )}
        </>
    );
}

export default AttachTrack;
