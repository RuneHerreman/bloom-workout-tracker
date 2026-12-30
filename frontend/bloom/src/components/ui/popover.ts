interface Edges { left: number; right: number }

/**
 * Where a popover starts: on its anchor's left edge, or, when it doesn't fit there, ending on the anchor's right edge.
 * It also hangs from the right when that keeps it inside its `card` and the left edge wouldn't (a control at the end of a
 * row). Only when it is too wide for both does it slide to where it fits. `end` says it hangs from the right.
 */
export function popoverLeft(anchor: Edges, width: number, screen: number, card?: Edges, margin = 8): { left: number; end: boolean } {
    const last = screen - margin - width;
    const fromRight = anchor.right - width;
    const rightFits = fromRight >= margin && fromRight <= last;
    const leavesCard = !!card && anchor.left + width > card.right && fromRight >= card.left;
    if (anchor.left <= last && !(leavesCard && rightFits)) return { left: Math.max(margin, anchor.left), end: false };
    if (rightFits) return { left: fromRight, end: true };
    return { left: Math.max(margin, last), end: true };
}
