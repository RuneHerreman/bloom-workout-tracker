import type { ReactNode } from "react";
import { Search, X } from "../icons/index.tsx";
import Input from "./Input.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

/** A row of filters and controls above a list or grid: search grows, the rest keeps its size, wraps on narrow screens. */
function Toolbar({ children, label, end }: { children: ReactNode; label?: string; end?: ReactNode }) {
    return (
        <div className="ui-toolbar" role="toolbar" aria-label={label}>
            {children}
            {end && <div className="ui-toolbar-end">{end}</div>}
        </div>
    );
}

/** The search box for a `Toolbar`: icon, placeholder as its name, a clear button once there is text. */
export function SearchField({ value, onChange, placeholder = "Search" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
    return (
        <span className="ui-search">
            <Input type="search" icon={<Search size={16} />} value={value} placeholder={placeholder}
                aria-label={placeholder} onChange={e => onChange(e.target.value)} />
            {value && <button type="button" className="ui-search-clear" aria-label={t("Clear search")} onClick={() => onChange("")}><X size={14} /></button>}
        </span>
    );
}

export default Toolbar;
