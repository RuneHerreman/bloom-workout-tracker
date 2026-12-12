import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { useField } from "./Field.tsx";
import "./ui.css";

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
    /** A unit or short text inside the box, on the right ("kg", "min"). */
    suffix?: ReactNode;
    /** An icon inside the box, on the left (search). */
    icon?: ReactNode;
    size?: "sm";
}

/** The one text/number/date box. Inside a `Field` it takes the field's id and description. */
const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ suffix, icon, size, className, ...rest }, ref) {
    const field = useField();
    const cls = ["ui-input", size === "sm" && "sm", suffix != null && "has-suffix", icon && "has-icon", className].filter(Boolean).join(" ");
    const input = <input ref={ref} id={field?.id} aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined} className={cls} {...rest} />;
    if (suffix == null && !icon) return input;
    return (
        <span className="ui-input-wrap">
            {icon && <span className="ui-input-icon" aria-hidden>{icon}</span>}
            {input}
            {suffix != null && <span className="ui-input-suffix" aria-hidden>{suffix}</span>}
        </span>
    );
});

export default Input;
