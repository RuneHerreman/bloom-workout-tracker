/**
 * A bar rounded only at its data end, square at the baseline: `end` says which side that is ("top" for bars that
 * grow up, "bottom" for the ones that hang below a zero line).
 */
export function barPath(x: number, y: number, w: number, h: number, radius: number, end: "top" | "bottom" = "top"): string {
    const r = Math.min(radius, h, w / 2);
    return end === "top"
        ? `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`
        : `M${x} ${y}V${y + h - r}Q${x} ${y + h} ${x + r} ${y + h}H${x + w - r}Q${x + w} ${y + h} ${x + w} ${y + h - r}V${y}Z`;
}
