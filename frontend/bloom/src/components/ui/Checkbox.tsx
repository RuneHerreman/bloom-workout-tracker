import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import "./ui.css";

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
    /** A visible label beside the box; without it give `aria-label`. */
    label?: ReactNode;
}

/** A native checkbox in Bloom's look (the box, a check drawn in CSS), optionally with its label. */
const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox({ label, className, ...rest }, ref) {
    const box = <input ref={ref} type="checkbox" className={`ui-check${className ? ` ${className}` : ""}`} {...rest} />;
    return label ? <label className="ui-check-label">{box}<span>{label}</span></label> : box;
});

export default Checkbox;
