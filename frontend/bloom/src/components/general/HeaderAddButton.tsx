import type { ReactNode } from "react";
import { Plus } from "../icons/index.tsx";
import Button from "../ui/Button.tsx";

interface HeaderAddButtonProps {
    /** Extra classes, e.g. to hide it where the tab bar's + already does the same. */
    className?: string;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    icon?: ReactNode;
}

/** The page's main "add" action: plus and label on desktop, just the plus on a phone. */
function HeaderAddButton({ label, onClick, disabled, icon, className }: HeaderAddButtonProps) {
    return (
        <Button variant="primary" icon={icon ?? <Plus aria-hidden />} className={`header-add-btn${className ? ` ${className}` : ""}`} onClick={onClick}
            disabled={disabled} title={label}>{label}</Button>
    );
}

export default HeaderAddButton;
