/** The day (yyyy-MM-dd) a moment falls on the viewer's own clock, not in UTC. */
export function localDay(at: Date | string = new Date()): string {
    const d = typeof at === "string" ? new Date(at) : at;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Midnight at the start of a yyyy-MM-dd day on the viewer's clock; `new Date("yyyy-MM-dd")` would be UTC midnight. */
export function atLocalMidnight(day: string): Date {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(y, m - 1, d);
}
