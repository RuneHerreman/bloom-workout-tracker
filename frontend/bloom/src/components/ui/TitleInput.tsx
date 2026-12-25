import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import "./ui.css";

interface TitleInputProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    "aria-label": string;
}

/** The name of a workout or template, edited in place: the page's title, on as many lines as it needs. Enter leaves the field. */
const TitleInput = forwardRef<HTMLTextAreaElement, TitleInputProps>(function TitleInput({ value, onChange, ...rest }, ref) {
    const own = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => own.current!);

    // As tall as its text, also when the column gets narrower.
    useLayoutEffect(() => {
        const el = own.current;
        if (!el) return;
        const fit = () => { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; };
        fit();
        let width = el.offsetWidth;
        const ro = new ResizeObserver(() => { if (el.offsetWidth !== width) { width = el.offsetWidth; fit(); } });
        ro.observe(el);
        return () => ro.disconnect();
    }, [value]);

    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } };
    return <textarea ref={own} rows={1} className="template-title-input" value={value} onKeyDown={onKeyDown}
        onChange={e => onChange(e.target.value.replace(/\s*\n\s*/g, " "))} {...rest} />;
});

export default TitleInput;
