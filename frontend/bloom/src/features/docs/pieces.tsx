import { useState, type ReactNode } from "react";
import { Check, Copy } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import {t} from "../../i18n/index.ts";

export interface Field { name: string; required?: boolean; type: string; values?: ReactNode; notes?: ReactNode }

/** What each field or column accepts; on phones every field is a small block instead of a row. */
export function FieldTable({ fields }: { fields: Field[] }) {
    return (
        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label={t("Fields")}>
            <table className="docs-table">
                <thead><tr><th>{t("Field")}</th><th>{t("Type")}</th><th>{t("Accepted values")}</th><th>{t("Notes")}</th></tr></thead>
                <tbody>
                    {fields.map(f => (
                        <tr key={f.name}>
                            <td><code>{f.name}</code>{f.required && <span className="docs-req" title={t("Required")}>{" "}{t("required")}</span>}</td>
                            <td className="docs-type">{f.type}</td>
                            <td>{f.values ?? ""}</td>
                            <td>{f.notes ?? ""}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export function CopyButton({ text }: { text: string }) {
    const [done, setDone] = useState(false);
    return (
        <Button size="sm" icon={done ? <Check size={13} /> : <Copy size={13} />}
            onClick={() => { navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1800); }); }}>
            {done ? t("Copied") : t("Copy")}
        </Button>
    );
}

/** A code block; the copy button sits in its own bar so it never covers the text. */
export function Code({ text, label, copy = true }: { text: string; label: string; copy?: boolean }) {
    return (
        <div className="docs-code">
            {copy && <div className="docs-code-bar"><CopyButton text={text} /></div>}
            <pre aria-label={label} tabIndex={0}>{text}</pre>
        </div>
    );
}
