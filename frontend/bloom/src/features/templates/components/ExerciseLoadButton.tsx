import { useRef, useState } from "react";
import { Dumbbell } from "../../../components/icons/index.tsx";
import Field from "../../../components/ui/Field.tsx";
import Select from "../../../components/ui/Select.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import type { LoadStyle } from "../api.ts";
import { t } from "../../../i18n/index.ts";

const STYLES = { TopSetBackOff: t("Top set + back-offs"), SameRir: t("Same RIR every set") } as const;
const PERCENTS = [5, 8, 10, 12, 15, 20];

interface ExerciseLoadButtonProps {
    loadStyle: LoadStyle | null | undefined;
    backOffPercent: number | null | undefined;
    onChange: (loadStyle: LoadStyle | null, backOffPercent: number | null) => void;
}

/**
 * How this exercise's suggested weights spread over its sets (#89): the default from Settings, or its own. The button
 * says only what differs from the default, so most exercises show just "Weights".
 */
function ExerciseLoadButton({ loadStyle, backOffPercent, onChange }: ExerciseLoadButtonProps) {
    const { preferences } = usePreferences();
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    const defaults = preferences.loggingAids;
    const style = loadStyle ?? defaults.loadStyle;
    const own = loadStyle != null || backOffPercent != null;
    const text = !own ? t("Weights")
        : style === "SameRir" ? STYLES.SameRir
        : t("Back-offs -{value}%", { value: backOffPercent ?? defaults.backOffPercent });

    return (
        <>
            <button ref={anchor} type="button" className="button-component modern" aria-haspopup="dialog" aria-expanded={open}
                onClick={() => setOpen(o => !o)}>
                <Dumbbell size={14} aria-hidden />
                <span>{text}</span>
            </button>
            {open && (
                <Sheet title={t("Suggested weights")} anchor={anchor} width={17.5} onClose={() => { setOpen(false); anchor.current?.focus(); }}>
                    <div className="load-style-fields">
                        <Field label={t("Working sets")}>
                            <Select size="sm" value={loadStyle ?? ""}
                                options={[{ value: "", label: t("Default ({value})", { value: STYLES[defaults.loadStyle] }) },
                                    ...Object.entries(STYLES).map(([value, label]) => ({ value, label }))]}
                                onChange={v => onChange(v === "" ? null : v as LoadStyle, backOffPercent ?? null)} />
                        </Field>
                        {style === "TopSetBackOff" && (
                            <Field label={t("Back-off sets")}>
                                <Select size="sm" value={backOffPercent == null ? "" : String(backOffPercent)}
                                    options={[{ value: "", label: t("Default ({value})", { value: `-${defaults.backOffPercent}%` }) },
                                        ...PERCENTS.map(n => ({ value: String(n), label: `-${n}%` }))]}
                                    onChange={v => onChange(loadStyle ?? null, v === "" ? null : Number(v))} />
                            </Field>
                        )}
                    </div>
                </Sheet>
            )}
        </>
    );
}

export default ExerciseLoadButton;
