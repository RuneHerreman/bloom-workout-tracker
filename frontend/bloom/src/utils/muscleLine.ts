/** "Quads, Hamstrings +3": the two main muscles, so an exercise's subtitle stays on one line. */
export function muscleLine(muscles: string[] = []): string {
    const more = muscles.length - 2;
    return `${muscles.slice(0, 2).join(", ")}${more > 0 ? ` +${more}` : ""}`;
}
