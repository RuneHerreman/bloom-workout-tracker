import Overlay from "../../../components/general/OverlayComponent.tsx";
import Button from "../../../components/ui/Button.tsx";
import Badge from "../../../components/ui/Badge.tsx";
import type { ImportSharedTemplateResponse } from "../share.ts";

interface ImportTemplateDialogProps {
    /** Null when the file can't be imported: `error` says why. */
    preview: ImportSharedTemplateResponse | null;
    error: string | null;
    busy: boolean;
    onConfirm: () => void;
    onClose: () => void;
}

function ImportTemplateDialog({ preview, error, busy, onConfirm, onClose }: ImportTemplateDialogProps) {
    const created = preview?.exercises.filter(e => e.isNew).length ?? 0;
    return (
        <Overlay title="Import template" subtitle={preview?.name} onClose={onClose}>
            <div className="template-import">
                {error && <div className="error-banner" role="alert">{error}</div>}
                {preview && (
                    <>
                        <ul className="template-import-list">
                            {preview.exercises.map((e, i) => (
                                <li key={i}>
                                    <span className="template-import-name">{e.name}</span>
                                    {e.isNew && <Badge tone="accent">New</Badge>}
                                    <span className="template-import-sets">{e.sets} {e.sets === 1 ? "set" : "sets"}</span>
                                </li>
                            ))}
                        </ul>
                        {created > 0 && <p className="template-import-hint">New exercises are added to your own exercises.</p>}
                    </>
                )}
                <div className="template-import-actions">
                    <Button variant="ghost" onClick={onClose}>Cancel</Button>
                    {preview && <Button variant="primary" busy={busy} onClick={onConfirm}>Import</Button>}
                </div>
            </div>
        </Overlay>
    );
}

export default ImportTemplateDialog;
