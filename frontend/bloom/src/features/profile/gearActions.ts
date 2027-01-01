import { renameGear, setGearIcon, setGearLimit, updateGear } from "../auth/api.ts";
import { forgetLogs } from "../logbook/api.ts";
import { forgetTemplates } from "../templates/api.ts";
import type { GearDetails } from "./GearDialog.tsx";
import type { GearKind } from "./gearKinds.ts";
import { t, tn } from "../../i18n/index.ts";

/** Someone's gear as the account has it: the names, and the icons and limits set on some of them. */
export interface GearCloset { gear?: string[]; gearIcons?: Record<string, string>; gearLimits?: Record<string, number> }

export const gearDetails = (closet: GearCloset, name: string): GearDetails =>
    ({ name, icon: (closet.gearIcons?.[name] ?? null) as GearKind | null, limit: closet.gearLimits?.[name] ?? null });

/** Stores the icon and the limit of an item that is on the list, as far as they differ from `had`. */
export async function saveGearDetails({ name, icon, limit }: GearDetails, had: Omit<GearDetails, "name"> = { icon: null, limit: null }) {
    if (icon !== had.icon) await setGearIcon(name, icon);
    if (limit !== had.limit) await setGearLimit(name, limit);
}

/**
 * Logs refer to gear by name, so a rename goes through the server, which renames it on every log and template too.
 * Returns what to tell the user about that, if anything.
 */
export async function changeGear(closet: GearCloset, from: string, details: GearDetails): Promise<string | null> {
    const to = details.name;
    let message: string | null = null;
    if (to !== from) {
        const result = await renameGear(from, to);
        // Logs and templates now carry the new name: reload them.
        forgetLogs();
        forgetTemplates();
        const touched = [
            result.workouts && tn(result.workouts, "{count} workout", "{count} workouts"),
            result.templates && tn(result.templates, "{count} template", "{count} templates"),
        ].filter(Boolean).join(` ${t("and")} `);
        if (touched) message = t("Renamed to “{to}”, in {touched} too.", { to, touched });
    }
    await saveGearDetails(details, gearDetails(closet, from));
    return message;
}

/** Takes it off the list; logs that used it keep the name. Returns the way back: the server drops the icon and limit too, so undo sets them again. */
export async function removeGear(closet: GearCloset, name: string): Promise<() => Promise<void>> {
    const before = closet.gear ?? [];
    await updateGear(before.filter(g => g !== name));
    return async () => {
        await updateGear(before);
        await saveGearDetails(gearDetails(closet, name));
    };
}
