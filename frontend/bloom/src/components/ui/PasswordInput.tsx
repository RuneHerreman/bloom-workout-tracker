import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "../icons/index.tsx";
import { useField } from "./Field.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

/** A password box with a show/hide button inside it. Inside a `Field` it takes the field's id. */
const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type">>(function PasswordInput({ className, ...rest }, ref) {
    const field = useField();
    const [shown, setShown] = useState(false);
    return (
        <span className="ui-input-wrap">
            <input ref={ref} id={field?.id} aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined}
                type={shown ? "text" : "password"} className={`ui-input has-suffix${className ? ` ${className}` : ""}`} {...rest} />
            <button type="button" className="ui-input-reveal" aria-label={shown ? t("Hide password") : t("Show password")} aria-pressed={shown} onClick={() => setShown(s => !s)}>
                {shown ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
            </button>
        </span>
    );
});

export default PasswordInput;
