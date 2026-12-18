import { useState } from "react";
import { FileText } from "../../components/icons/index.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import type { ImportBatchSummary } from "../logbook/api.ts";
import UndoImport from "./UndoImport.tsx";
import Card from "../../components/ui/Card.tsx";
import { locale } from "../../i18n/index.ts";
import {t, tn} from "../../i18n/index.ts";

const when = (iso: string) => new Date(iso).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Past imports, newest first; each can be undone (with a confirm) as long as it hasn't been already. */
function ImportHistory({ history, onUndo }: { history: ImportBatchSummary[] | null; onUndo: (id: string) => Promise<void> }) {
    const [busy, setBusy] = useState<string | null>(null);

    if (!history || history.length === 0) return null;

    return (
        <Card as="section" className="imp-history" aria-label={t("Your imports")}>
            <CardHeader title={t("Your imports")} />
            <ListCard flat>
                {history.map(b => {
                    const added = [
                        b.workouts ? tn(b.workouts, "{count} workout", "{count} workouts") : null,
                        b.exercises ? tn(b.exercises, "{count} new exercise", "{count} new exercises") : null,
                        b.templates ? tn(b.templates, "{count} template", "{count} templates") : null,
                        b.bodyEntries ? tn(b.bodyEntries, "{count} weigh-in", "{count} weigh-ins") : null,
                        b.foodDays ? t("{value} of food", { value: tn(b.foodDays, "{count} day", "{count} days") }) : null,
                        b.expenditureDays ? t("{value} of expenditure", { value: tn(b.expenditureDays, "{count} day", "{count} days") }) : null,
                    ].filter(Boolean).join(" · ");
                    return (
                        <ListCardItem key={b.id} className={b.undoneAt ? "undone" : ""} leading={<FileText size={16} aria-hidden />}
                            trailing={b.undoneAt ? (
                                <span className="imp-history-tag">{t("Undone {value}", { value: new Date(b.undoneAt).toLocaleDateString(locale(), { day: "numeric", month: "short" }) })}</span>
                            ) : (
                                <UndoImport busy={busy === b.id} onUndo={async () => { setBusy(b.id); await onUndo(b.id); setBusy(null); }} />
                            )}>
                            <b>{b.fileName}</b>
                            <span className="imp-muted small">{when(b.importedAt)} · {added || t("nothing added")}</span>
                        </ListCardItem>
                    );
                })}
            </ListCard>
        </Card>
    );
}

export default ImportHistory;
