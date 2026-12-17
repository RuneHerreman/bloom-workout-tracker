import { useState } from "react";
import { FileText } from "lucide-react";
import CardHeader from "../../components/ui/CardHeader.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import type { ImportBatchSummary } from "../logbook/api.ts";
import UndoImport from "./UndoImport.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Past imports, newest first; each can be undone (with a confirm) as long as it hasn't been already. */
function ImportHistory({ history, onUndo }: { history: ImportBatchSummary[] | null; onUndo: (id: string) => Promise<void> }) {
    const [busy, setBusy] = useState<string | null>(null);

    if (!history || history.length === 0) return null;

    return (
        <Card as="section" className="imp-history" aria-label="Your imports">
            <CardHeader title="Your imports" />
            <ListCard flat>
                {history.map(b => {
                    const added = [
                        b.workouts ? plural(b.workouts, "workout") : null,
                        b.exercises ? plural(b.exercises, "new exercise") : null,
                        b.templates ? plural(b.templates, "template") : null,
                        b.bodyEntries ? plural(b.bodyEntries, "weigh-in") : null,
                        b.foodDays ? `${plural(b.foodDays, "day")} of food` : null,
                        b.expenditureDays ? `${plural(b.expenditureDays, "day")} of expenditure` : null,
                    ].filter(Boolean).join(" · ");
                    return (
                        <ListCardItem key={b.id} className={b.undoneAt ? "undone" : ""} leading={<FileText size={16} aria-hidden />}
                            trailing={b.undoneAt ? (
                                <span className="imp-history-tag">Undone {new Date(b.undoneAt).toLocaleDateString(locale(), { day: "numeric", month: "short" })}</span>
                            ) : (
                                <UndoImport busy={busy === b.id} onUndo={async () => { setBusy(b.id); await onUndo(b.id); setBusy(null); }} />
                            )}>
                            <b>{b.fileName}</b>
                            <span className="imp-muted small">{when(b.importedAt)} · {added || "nothing added"}</span>
                        </ListCardItem>
                    );
                })}
            </ListCard>
        </Card>
    );
}

export default ImportHistory;
