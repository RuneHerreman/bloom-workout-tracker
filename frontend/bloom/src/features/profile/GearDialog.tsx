import { useId, useState, type FormEvent } from "react";
import { GEAR_KINDS, KIND_LABELS, SHOE_LIFE_KM, gearKind, travels, usualLimit, type GearKind } from "./gearKinds.ts";
import GearIcon from "./GearIcon.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import Button from "../../components/ui/Button.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { Trash2 } from "../../components/icons/index.tsx";
import { t } from "../../i18n/index.ts";

const MAX_KM = 100_000;

/** What can be set on an item. `icon` and `limit` are null when they follow from the name and the kind. */
export interface GearDetails { name: string; icon: GearKind | null; limit: number | null }

interface GearDialogProps {
    /** The item to edit, with the kilometres it did; without one it adds. */
    item?: GearDetails & { km: number };
    /** Every name in use, so two items never share one. */
    taken: string[];
    /** Rejects with what went wrong. */
    onSave: (details: GearDetails) => Promise<void>;
    onRemove?: () => void;
    onClose: () => void;
}

/** One gear item, new or existing: its name, what it is, and after how many km it's due. */
function GearDialog({ item, taken, onSave, onRemove, onClose }: GearDialogProps) {
    const [name, setName] = useState(item?.name ?? "");
    const [icon, setIcon] = useState<GearKind | null>(item?.icon ?? null);
    // Until you type one, the limit follows the kind.
    const [limit, setLimit] = useState<string | null>(item?.limit != null ? (item.limit ? String(item.limit) : "") : null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const kindLabel = useId();
    const clean = name.trim().replace(/\s+/g, " ");
    const guessed = gearKind(clean);
    const kind = icon ?? guessed;
    const shown = icon ?? (clean ? guessed : null);
    const usual = usualLimit(kind);
    const km = limit === null ? usual : Number(limit);
    const limitError = km > MAX_KM ? t("At most {max} km", { max: MAX_KM.toLocaleString() }) : null;

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!clean || saving || (travels(kind) && limitError)) return;
        if (taken.some(g => g !== item?.name && g.toLowerCase() === clean.toLowerCase())) {
            setError(t("“{name}” is already in your gear.", { name: clean }));
            return;
        }
        setSaving(true);
        setFailed(null);
        try {
            await onSave({ name: clean, icon: icon === guessed ? null : icon, limit: travels(kind) && km !== usual ? km : null });
            onClose();
        } catch (err) {
            setFailed((err as { error?: string })?.error ?? t("Couldn't save your gear. Try again."));
            setSaving(false);
        }
    }

    return (
        <Overlay title={item ? t("Edit gear") : t("Add gear")} panelClassName="form-dialog" onClose={onClose}>
            <form className="gear-form" onSubmit={submit} noValidate>
                {failed && <div className="error-banner">{failed}</div>}
                <Field label={t("Name")} error={error}>
                    <Input value={name} maxLength={100} placeholder={t("e.g. Nike Pegasus 41")} onChange={e => { setName(e.target.value); setError(null); }} />
                </Field>
                <div className="ui-field">
                    <span className="ui-field-label" id={kindLabel}>{t("Kind")}</span>
                    <div className="gear-kinds" role="group" aria-labelledby={kindLabel}>
                        {GEAR_KINDS.map(k => (
                            <button key={k} type="button" className="gear-kind" aria-pressed={shown === k} onClick={() => setIcon(k)}>
                                <GearIcon kind={k} size={20} />
                                <span>{KIND_LABELS[k]}</span>
                            </button>
                        ))}
                    </div>
                </div>
                {shown && travels(kind) && (
                    <Field label={t("Replace after")} error={limitError} hint={item && item.km > 0 ? t("{km} km so far", { km: Math.round(item.km).toLocaleString() }) : undefined}
                        info={kind === "shoe" ? t("About {SHOE_LIFE_KM} km is a usual life for running shoes", { SHOE_LIFE_KM }) : undefined}>
                        <Input inputMode="numeric" value={limit ?? (usual ? String(usual) : "")} suffix="km" placeholder={t("No limit")} maxLength={6}
                            onChange={e => setLimit(e.target.value.replace(/\D/g, ""))} />
                    </Field>
                )}
                <SheetActions>
                    {onRemove && <Button variant="danger-ghost" iconOnly label={t("Remove from your gear")} icon={<Trash2 aria-hidden />} disabled={saving} onClick={onRemove} />}
                    <Button type="submit" variant="primary" busy={saving} disabled={!clean}>{item ? t("Save") : t("Add gear")}</Button>
                </SheetActions>
            </form>
        </Overlay>
    );
}

export default GearDialog;
