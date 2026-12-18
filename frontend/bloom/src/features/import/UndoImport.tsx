import { useRef, useState } from "react";
import { Undo2 } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import {t} from "../../i18n/index.ts";

/** "Undo" for one import, with a confirm: it removes everything that import added. */
function UndoImport({ onUndo, busy, label = "Undo" }: { onUndo: () => void; busy?: boolean; label?: string }) {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLSpanElement>(null);
    return (
        <span ref={anchor}>
            <Button variant="ghost" size="sm" icon={<Undo2 aria-hidden />} busy={busy} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                {busy ? t("Undoing…") : label}
            </Button>
            {open && (
                <Sheet title={t("Undo this import?")} anchor={anchor} onClose={() => setOpen(false)}>
                    <p className="imp-muted">{t("Everything it added is removed. Your own entries stay.")}</p>
                    <div className="imp-actions">
                        <Button variant="ghost" onClick={() => setOpen(false)}>{t("Keep it")}</Button>
                        <Button variant="danger" onClick={() => { setOpen(false); onUndo(); }}>{t("Undo import")}</Button>
                    </div>
                </Sheet>
            )}
        </span>
    );
}

export default UndoImport;
