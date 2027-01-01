import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import "./ui.css";

interface TitleInputProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    "aria-label": string;
}

/** The name of a workout or template, edited in place: the page's title, on as many lines as it needs. Enter leaves the field.
 *  In a phone's header it is one line ending in "…" until you tap it. */
const TitleInput = forwardRef<HTMLTextAreaElement, TitleInputProps>(function TitleInput({ value, onChange, ...rest }, ref) {
    const own = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => own.current!);

    // As tall as its text, also when the column gets narrower.
    useLayoutEffect(() => {
        const el = own.current;
        if (!el) return;
        const fit = () => { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; };
        fit();
        el.addEventListener("focus", fit);
        el.addEventListener("blur", fit);
        let width = el.offsetWidth;
        const ro = new ResizeObserver(() => { if (el.offsetWidth !== width) { width = el.offsetWidth; fit(); } });
        ro.observe(el);
        return () => { ro.disconnect(); el.removeEventListener("focus", fit); el.removeEventListener("blur", fit); };
    }, [value]);

    // A press elsewhere takes the focus away between pointer down and up. Closing to one line right then moves what's under
    // the pointer and the click misses it, so the title stays open (`held`) until that click is done.
    useEffect(() => {
        const el = own.current;
        const box = el?.parentElement;
        if (!el || !box) return;
        let pressed = false;
        const down = () => { pressed = true; };
        const up = () => { pressed = false; setTimeout(() => box.classList.remove("held")); };
        const blur = () => { if (pressed) box.classList.add("held"); };
        document.addEventListener("mousedown", down, true);
        document.addEventListener("mouseup", up, true);
        el.addEventListener("blur", blur);
        return () => {
            document.removeEventListener("mousedown", down, true);
            document.removeEventListener("mouseup", up, true);
            el.removeEventListener("blur", blur);
        };
    }, []);

    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } };
    return (
        <span className="title-input">
            <textarea ref={own} rows={1} className="template-title-input" value={value} onKeyDown={onKeyDown}
                onChange={e => onChange(e.target.value.replace(/\s*\n\s*/g, " "))} {...rest} />
            {value && <span className="title-input-line" aria-hidden>{value}</span>}
        </span>
    );
});

export default TitleInput;
