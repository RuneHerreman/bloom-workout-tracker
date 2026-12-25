import { createContext, useContext, useId, type ReactNode } from "react";
import InfoHint from "../general/InfoHint.tsx";
import "./ui.css";

interface FieldIds { id: string; describedBy?: string; invalid: boolean; name?: string }
const FieldContext = createContext<FieldIds | null>(null);

/** The id, description and error state of the `Field` around a control; `Input` and `Select` pick it up. */
// eslint-disable-next-line react-refresh/only-export-components
export function useField() { return useContext(FieldContext); }

interface FieldProps {
    label: ReactNode;
    children: ReactNode;
    /** One short line under the control. Prefer `info` for anything longer. */
    hint?: ReactNode;
    /** An (i) next to the label that opens an explanation. */
    info?: ReactNode;
    error?: string | null;
    /** Spans both columns of a `FieldGrid`. */
    wide?: boolean;
    /** What goes in it needs the whole width on a phone (an email, a password); short ones share a row there. */
    long?: boolean;
    /** What goes in it says enough by itself; the label is only read out. */
    hideLabel?: boolean;
    className?: string;
}

/** A label above a control (`Input`, `Select`, or any control given `useField().id`), with an optional hint or error. */
function Field({ label, children, hint, info, error, wide, long, hideLabel, className }: FieldProps) {
    const id = useId();
    const hintId = hint || error ? `${id}-hint` : undefined;
    const cls = ["ui-field", wide && "wide", long && "long", className].filter(Boolean).join(" ");
    return (
        <FieldContext.Provider value={{ id, describedBy: hintId, invalid: !!error, name: typeof label === "string" ? label : undefined }}>
            <div className={cls}>
                <span className={hideLabel ? "sr-only" : "ui-field-label"}>
                    <label htmlFor={id}>{label}</label>
                    {info && <InfoHint title={typeof label === "string" ? label : undefined}>{info}</InfoHint>}
                </span>
                {children}
                {(error || hint) && <span id={hintId} className={`ui-field-hint${error ? " error" : ""}`} role={error ? "alert" : undefined}>{error ?? hint}</span>}
            </div>
        </FieldContext.Provider>
    );
}

/** Fields side by side: two (or three) columns, two on a phone. A `long` field, or a row of choices, takes the whole row there. */
export function FieldGrid({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) {
    return <div className={`ui-field-grid cols-${cols}`}>{children}</div>;
}

export default Field;
