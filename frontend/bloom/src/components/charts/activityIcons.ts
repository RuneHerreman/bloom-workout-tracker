/** Half an icon's width and a little air, in the chart's units (1/16 rem). */
const HALF = 10;

/**
 * Where each stretch's icon goes, in the order given: over the middle of its line, moved along the line when another icon is
 * already there, and left out (null) when its line is too short for that. The line itself always stays.
 */
export function placeIcons(lines: readonly { left: number; width: number }[]): (number | null)[] {
    const at: (number | null)[] = lines.map(() => null);
    let taken = -Infinity;
    const middle = (i: number) => lines[i].left + lines[i].width / 2;
    for (const i of lines.map((_, k) => k).sort((a, b) => middle(a) - middle(b))) {
        const x = Math.max(middle(i), taken + HALF);
        if (x > middle(i) && x > lines[i].left + lines[i].width) continue;
        at[i] = x;
        taken = x + HALF;
    }
    return at;
}
