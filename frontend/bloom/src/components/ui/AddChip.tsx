import type { ReactNode } from "react";
import { Plus } from "../icons/index.tsx";
import "./ui.css";

interface AddChipProps {
    /** What it adds ("Skyr"). */
    children: ReactNode;
    /** Why or how much, muted after the name ("690 g · +76 g protein"). */
    detail?: ReactNode;
    onClick: () => void;
    disabled?: boolean;
}

/** A one-line pill that adds something to what you're building (a food to the plate): plus, name, muted detail. */
function AddChip({ children, detail, onClick, disabled }: AddChipProps) {
    return (
        <button type="button" className="ui-add-chip" disabled={disabled} onClick={onClick}>
            <Plus aria-hidden />
            <span className="ui-add-chip-name">{children}</span>
            {detail != null && <span className="ui-add-chip-detail">{detail}</span>}
        </button>
    );
}

export default AddChip;
