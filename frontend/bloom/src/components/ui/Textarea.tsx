import { forwardRef, type TextareaHTMLAttributes } from "react";
import { useField } from "./Field.tsx";
import "./ui.css";

/** The multi-line box, same look as `Input`. Inside a `Field` it takes the field's id and description. */
const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
    const field = useField();
    return <textarea ref={ref} id={field?.id} aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined}
        className={`ui-input ui-textarea${className ? ` ${className}` : ""}`} {...rest} />;
});

export default Textarea;
