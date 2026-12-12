import type { ReactNode } from "react";
import { Plus } from "lucide-react";

interface HeaderAddButtonProps {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    icon?: ReactNode;
}

/** The page's main "add" action: plus and label on desktop, just the plus on a phone. */
function HeaderAddButton({ label, onClick, disabled, icon }: HeaderAddButtonProps) {
    return (
        <button type="button" className="button-component green header-add-btn" onClick={onClick} disabled={disabled} title={label}>
            {icon ?? <Plus size={16} aria-hidden />}
            <span className="header-add-label">{label}</span>
        </button>
    );
}

export default HeaderAddButton;
