import { useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "../icons/index.tsx";
import Sheet from "./Sheet.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

export interface MenuAction { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean }

/** A "more" button with a list of actions (export, duplicate, delete). Danger actions go last, in red. */
function Menu({ label = t("More actions"), actions, trigger }: { label?: string; actions: MenuAction[]; trigger?: ReactNode }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLButtonElement>(null);
    return (
        <>
            <button ref={ref} type="button" className="ui-menu-trigger" aria-label={trigger ? undefined : label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                {trigger ?? <MoreHorizontal size={18} aria-hidden />}
            </button>
            {open && (
                <Sheet title={label} anchor={ref} onClose={() => setOpen(false)} width={12} menu>
                    <ul className="ui-menu-list">
                        {actions.map(a => (
                            <li key={a.label}>
                                <button type="button" className={`ui-menu-item${a.danger ? " danger" : ""}`} disabled={a.disabled}
                                    onClick={() => { setOpen(false); a.onSelect(); }}>
                                    {a.icon && <span className="ui-menu-icon" aria-hidden>{a.icon}</span>}
                                    <span className="ui-menu-label">{a.label}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </Sheet>
            )}
        </>
    );
}

export default Menu;
