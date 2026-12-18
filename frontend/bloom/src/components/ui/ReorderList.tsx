import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { GripVertical, X } from "../icons/index.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

/** `name` names the row's buttons when the label isn't plain text. */
export interface ReorderItem { key: string; label: ReactNode; name?: string }

interface ReorderListProps {
    label: string;
    items: ReorderItem[];
    onReorder: (keys: string[]) => void;
    /** Shows a remove button per row; left out, rows can only be moved. */
    onRemove?: (key: string) => void;
    /** Keeps at least this many rows: their remove buttons are disabled. */
    min?: number;
}

const nameOf = (item: ReorderItem) => item.name ?? (typeof item.label === "string" ? item.label : item.key);

/**
 * A short list you put in order by dragging a row's grip (mouse or touch); with the keyboard, focus the grip and use
 * the arrow keys. The order is the list's own: no numbers next to it.
 */
function ReorderList({ label, items, onReorder, onRemove, min = 0 }: ReorderListProps) {
    const help = useId();
    const list = useRef<HTMLOListElement>(null);
    const [drag, setDrag] = useState<{ key: string; to: number } | null>(null);

    const move = (from: number, to: number) => {
        if (from === to || to < 0 || to >= items.length) return;
        const keys = items.map(i => i.key);
        const [k] = keys.splice(from, 1);
        keys.splice(to, 0, k);
        onReorder(keys);
    };
    const indexAt = (y: number) => {
        const rows = [...(list.current?.children ?? [])] as HTMLElement[];
        const i = rows.findIndex(r => y < r.getBoundingClientRect().top + r.offsetHeight / 2);
        return i < 0 ? rows.length - 1 : i;
    };

    const onDown = (key: string) => (e: PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ key, to: items.findIndex(i => i.key === key) });
    };
    const onMove = (e: PointerEvent<HTMLButtonElement>) => {
        if (drag) setDrag({ ...drag, to: indexAt(e.clientY) });
    };
    const onUp = () => {
        if (drag) move(items.findIndex(i => i.key === drag.key), drag.to);
        setDrag(null);
    };
    const onKey = (from: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
        const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (!by) return;
        e.preventDefault();
        move(from, from + by);
        // Keep focus on the moved row's grip.
        requestAnimationFrame(() => (list.current?.children[from + by]?.querySelector(".ui-reorder-grip") as HTMLElement | null)?.focus());
    };

    // While dragging, show the order it would end up in.
    const shown = drag ? (() => {
        const rest = items.filter(i => i.key !== drag.key);
        rest.splice(drag.to, 0, items.find(i => i.key === drag.key)!);
        return rest;
    })() : items;

    return (
        <>
        <ol ref={list} className="ui-reorder" aria-label={label}>
            {shown.map((item, i) => (
                <li key={item.key} className={`ui-reorder-row${drag?.key === item.key ? " dragging" : ""}`}>
                    <button type="button" className="ui-reorder-grip" aria-label={t("Move {value}, {value2} of {count}", { value: nameOf(item), value2: i + 1, count: items.length })}
                        aria-describedby={help}
                        onPointerDown={onDown(item.key)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}
                        onKeyDown={onKey(i)}>
                        <GripVertical size={16} aria-hidden />
                    </button>
                    <span className="ui-reorder-label">{item.label}</span>
                    {onRemove && (
                        <button type="button" className="ui-reorder-remove" disabled={items.length <= min}
                            aria-label={t("Remove {value}", { value: nameOf(item) })} onClick={() => onRemove(item.key)}>
                            <X size={15} aria-hidden />
                        </button>
                    )}
                </li>
            ))}
        </ol>
        <span id={help} hidden>{t("Drag, or use the up and down arrow keys")}</span>
        </>
    );
}

export default ReorderList;
