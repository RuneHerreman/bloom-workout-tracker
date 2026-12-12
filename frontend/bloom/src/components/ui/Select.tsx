import { forwardRef, type SelectHTMLAttributes } from "react";
import { useField } from "./Field.tsx";
import "./ui.css";

export interface SelectOption<T extends string = string> { value: T; label: string; disabled?: boolean }

interface SelectProps<T extends string> extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size" | "onChange"> {
    options?: readonly SelectOption<T>[];
    onChange?: (value: T) => void;
    size?: "sm";
    /** Borderless, for a select inside a sentence or toolbar. */
    quiet?: boolean;
}

/**
 * A native `<select>` in Bloom's look: the phone's own picker, keyboard and screen readers for free. The closed box
 * matches `Input`; the open list is styled where the browser supports it (`appearance: base-select`).
 */
const Select = forwardRef<HTMLSelectElement, SelectProps<string>>(function Select({ options, onChange, size, quiet, className, children, ...rest }, ref) {
    const field = useField();
    const cls = ["ui-select", size === "sm" && "sm", quiet && "quiet", className].filter(Boolean).join(" ");
    return (
        <select ref={ref} id={field?.id} aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined}
            className={cls} onChange={e => onChange?.(e.target.value)} {...rest}>
            {options?.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
            {children}
        </select>
    );
}) as <T extends string>(props: SelectProps<T> & { ref?: React.Ref<HTMLSelectElement> }) => React.ReactElement;

export default Select;
