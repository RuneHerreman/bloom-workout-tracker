import { Link2 } from "../icons/index.tsx";
import {t} from "../../i18n/index.ts";

interface SupersetLinkProps {
    /** This exercise and the one below it are in the same superset or circuit. */
    linked: boolean;
    /** The group has three or more exercises: a circuit, not a superset. */
    circuit?: boolean;
    onLink: () => void;
    onUnlink: () => void;
}

/**
 * Sits in the gap under an exercise card. Linked: a line joins the two cards, with a chain on it (press to cut it).
 * Not linked: a small chain that makes them a superset.
 */
function SupersetLink({ linked, circuit = false, onLink, onUnlink }: SupersetLinkProps) {
    const kind = circuit ? "Circuit" : "Superset";
    const label = linked ? t("Unlink {value}", { value: kind.toLowerCase() }) : t("Superset with next");
    return (
        <div className={`superset-link${linked ? " linked" : ""}`}>
            <button type="button" aria-label={label} title={label} onClick={linked ? onUnlink : onLink}>
                <Link2 size={14} aria-hidden />
                <span>{linked ? kind : t("Superset with next")}</span>
            </button>
        </div>
    );
}

export default SupersetLink;
