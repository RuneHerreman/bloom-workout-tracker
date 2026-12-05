import type { KeyboardEvent } from "react";
import { nextInRound } from "./exerciseGroups.ts";

/**
 * In a superset or circuit, finishing a set sends you to the same set of the next exercise in the group
 * (A1 set 1 → A2 set 1), and round the group again after the last one (A2 set 1 → A1 set 2). The rest
 * comes after the round. Cards of a group carry data-group="A"; null when the row isn't in one or the round is over.
 */
export function nextCellInGroup(row: Element): HTMLInputElement | null {
    const card = row.closest<HTMLElement>("[data-group]");
    if (!card?.parentElement) return null;
    const members = [...card.parentElement.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.dataset.group === card.dataset.group);
    const rowsOf = (m: HTMLElement) => [...m.querySelectorAll(".set-row")];
    const rows = members.map(rowsOf);
    const member = members.indexOf(card);
    const setIndex = rows[member]!.indexOf(row);
    if (member < 0 || setIndex < 0) return null;
    const next = nextInRound(rows.map(r => r.length), member, setIndex);
    return next ? rows[next.member]![next.setIndex]!.querySelector("input") : null;
}

/**
 * Spreadsheet-style movement between set cells: ↑/↓ go to the same column in the
 * row above/below, ←/→ to the previous/next cell (number inputs have no caret
 * position, so they always move). Up/down replace the browser's number stepping.
 * Enter (the phone keyboard's Next/Go) walks forward: reps → weight → RIR, then the
 * first cell of the next set; on the last set it closes the keyboard. In a superset or circuit the last
 * cell of a set goes to the next exercise of the group instead (see nextCellInGroup).
 */
export function moveBetweenCells(e: KeyboardEvent<HTMLDivElement>) {
    const input = e.target as HTMLElement;
    if (input.tagName !== "INPUT" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const cells = (row: Element | null) => (row ? [...row.querySelectorAll<HTMLInputElement>("input")] : []);
    const row = e.currentTarget;
    const own = cells(row);
    const col = own.indexOf(input as HTMLInputElement);
    let next: HTMLInputElement | undefined;
    const sibling = (from: Element, dir: "up" | "down") => {
        let el = dir === "up" ? from.previousElementSibling : from.nextElementSibling;
        while (el && !el.classList.contains("set-row")) {
            el = dir === "up" ? el.previousElementSibling : el.nextElementSibling;
        }
        return el;
    };

    if (e.key === "Enter") {
        e.preventDefault();
        next = own[col + 1] ?? nextCellInGroup(row) ?? cells(sibling(row, "down"))[0];
        if (!next) (input as HTMLInputElement).blur();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const target = cells(sibling(row, e.key === "ArrowUp" ? "up" : "down"));
        next = target[Math.min(col, target.length - 1)];
        e.preventDefault(); // no number stepping, even at the first/last row
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const el = input as HTMLInputElement;
        const caretMovable = el.type !== "number" && el.selectionStart !== null &&
            (e.key === "ArrowLeft" ? el.selectionStart > 0 : (el.selectionEnd ?? 0) < el.value.length);
        if (caretMovable) return;
        next = own[col + (e.key === "ArrowLeft" ? -1 : 1)];
        if (next) e.preventDefault();
    }
    if (next) { next.focus(); next.select(); }
}
