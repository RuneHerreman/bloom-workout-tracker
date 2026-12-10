/**
 * The on-screen keyboard. The viewport is set to `interactive-widget=resizes-content` (index.html), so when the keyboard
 * opens the page gets shorter instead of the browser scrolling the whole page up: a full-screen sheet keeps its header
 * and its bottom bar (search, amount) rides up with the keyboard. While it's open, `keyboard-open` on <html> hides the
 * bottom navigation so it doesn't ride up too and take the room.
 */
const TYPING = new Set(["text", "search", "email", "number", "tel", "url", "password", "time", "date"]);

function opensKeyboard(el: Element | null): boolean {
    if (!(el instanceof HTMLElement)) return false;
    if (el instanceof HTMLTextAreaElement || el.isContentEditable) return true;
    return el instanceof HTMLInputElement && TYPING.has(el.type) && !el.readOnly;
}

export function trackKeyboard() {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const root = document.documentElement;
    document.addEventListener("focusin", e => { if (opensKeyboard(e.target as Element)) root.classList.add("keyboard-open"); });
    // Moving from one field to the next keeps it open: look once focus has settled.
    document.addEventListener("focusout", () => setTimeout(() => {
        if (!opensKeyboard(document.activeElement)) root.classList.remove("keyboard-open");
    }, 0));
}
