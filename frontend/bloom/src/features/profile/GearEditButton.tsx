import { useState } from "react";
import Button from "../../components/ui/Button.tsx";
import { Pencil } from "../../components/icons/index.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { t } from "../../i18n/index.ts";
import GearDialog, { type GearDetails } from "./GearDialog.tsx";
import { changeGear, gearDetails, removeGear, type GearCloset } from "./gearActions.ts";

/** Changes or removes one gear item, from its own page. */
function GearEditButton({ name, km, closet, onChanged }: {
    name: string;
    /** What it did so far. */
    km: number;
    closet: GearCloset;
    /** Saved: what it's called now (null: taken off the list). */
    onChanged: (name: string | null) => void;
}) {
    const [open, setOpen] = useState(false);
    const { showToast } = useToast();

    async function save(details: GearDetails) {
        const message = await changeGear(closet, name, details);
        if (message) showToast({ message });
        onChanged(details.name);
    }

    async function remove() {
        setOpen(false);
        const failed = () => showToast({ message: t("Couldn't save your gear. Try again.") });
        try {
            const undo = await removeGear(closet, name);
            onChanged(null);
            showToast({ message: t("Removed “{name}”.", { name }), actionLabel: t("Undo"), onAction: () => void undo().then(() => onChanged(name), failed) });
        } catch { failed(); }
    }

    return (
        <>
            <Button variant="soft" icon={<Pencil aria-hidden />} onClick={() => setOpen(true)}>{t("Edit")}</Button>
            {open && <GearDialog item={{ ...gearDetails(closet, name), km }} taken={closet.gear ?? []} onSave={save} onRemove={() => void remove()} onClose={() => setOpen(false)} />}
        </>
    );
}

export default GearEditButton;
