import { useRef, useState } from "react";
import { Check, ChevronDown } from "../../../components/icons/index.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import {t} from "../../../i18n/index.ts";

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

/** One of a few levels: the trigger shows the level as bars, a `Sheet` lists them all. */
function ActivityPicker({ options, value, suggested, onChange }: ActivityPickerProps) {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const index = Math.max(0, options.findIndex(o => o.key === value));
    const current = options[index];

    return (
        <>
            <button ref={trigger} type="button" className="level-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                <LevelBars level={index + 1} of={options.length} />
                <span className="level-text">
                    <b>{current.label}</b>
                    <small>{current.desc}</small>
                </span>
                <ChevronDown size={16} className="level-chevron" aria-hidden />
            </button>
            {open && (
                <Sheet title={t("Activity")} anchor={trigger} onClose={() => setOpen(false)} width={21} menu>
                    <ul className="ui-menu-list">
                        {options.map((o, i) => (
                            <li key={o.key}>
                                <button type="button" className="ui-menu-item" aria-pressed={o.key === value} onClick={() => { onChange(o.key); setOpen(false); }}>
                                    <LevelBars level={i + 1} of={options.length} />
                                    <span className="ui-menu-label level-text">
                                        <b>{o.label}{o.key === suggested && <em>{t("From your training")}</em>}</b>
                                        <small>{o.desc}</small>
                                    </span>
                                    {o.key === value && <Check size={15} aria-hidden />}
                                </button>
                            </li>
                        ))}
                    </ul>
                </Sheet>
            )}
        </>
    );
}

export default ActivityPicker;
