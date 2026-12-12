import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface ActivityOption { key: string; label: string; desc: string }

interface ActivityPickerProps {
    options: ActivityOption[];
    value: string;
    /** The level your logged training points to. */
    suggested?: string;
    onChange: (key: string) => void;
}

/** Rising bars, lit up to the level: the same signal meter as the session effort. */
function LevelBars({ level, of }: { level: number; of: number }) {
    return (
        <span className="level-bars" aria-hidden>
            {Array.from({ length: of }, (_, i) => (
                <span key={i} className={i < level ? "lit" : undefined} style={{ height: `${40 + (i / (of - 1)) * 60}%` }} />
            ))}
        </span>
    );
}

/** A dropdown for one of a few levels: the trigger shows the level as bars, the list shows them all. */
function ActivityPicker({ options, value, suggested, onChange }: ActivityPickerProps) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const items = useRef<(HTMLButtonElement | null)[]>([]);
    const listId = useId();
    const index = Math.max(0, options.findIndex(o => o.key === value));
    const current = options[index];

    useEffect(() => {
        if (!open) return;
        items.current[index]?.focus();
        const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
        document.addEventListener("pointerdown", away);
        return () => document.removeEventListener("pointerdown", away);
    }, [open, index]);

    function pick(key: string) {
        onChange(key);
        setOpen(false);
        trigger.current?.focus();
    }

    function onListKey(e: React.KeyboardEvent, i: number) {
        const go = (n: number) => { e.preventDefault(); items.current[(n + options.length) % options.length]?.focus(); };
        if (e.key === "ArrowDown") go(i + 1);
        else if (e.key === "ArrowUp") go(i - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(options.length - 1);
        else if (e.key === "Escape") { e.preventDefault(); setOpen(false); trigger.current?.focus(); }
        else if (e.key === "Tab") setOpen(false);
    }

    return (
        <div className="level-picker" ref={root}>
            <button ref={trigger} type="button" className="level-trigger" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
                onClick={() => setOpen(o => !o)}
                onKeyDown={e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); } }}>
                <LevelBars level={index + 1} of={options.length} />
                <span className="level-text">
                    <b>{current.label}</b>
                    <small>{current.desc}</small>
                </span>
                <ChevronDown size={16} className="level-chevron" aria-hidden />
            </button>
            {open && (
                <div className="level-list" id={listId} role="listbox" aria-label="Activity level">
                    {options.map((o, i) => (
                        <button key={o.key} ref={el => { items.current[i] = el; }} type="button" role="option" aria-selected={o.key === value}
                            className={`level-option${o.key === value ? " selected" : ""}`} tabIndex={o.key === value ? 0 : -1}
                            onClick={() => pick(o.key)} onKeyDown={e => onListKey(e, i)}>
                            <LevelBars level={i + 1} of={options.length} />
                            <span className="level-text">
                                <b title={o.key === suggested ? "Matches your logged training" : undefined}>{o.label}{o.key === suggested && <em>Yours</em>}</b>
                                <small>{o.desc}</small>
                            </span>
                            {o.key === value && <Check size={15} className="level-check" aria-hidden />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export default ActivityPicker;
