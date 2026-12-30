/**
 * PRs, Volume and Cardio became the exercise page (#393): where an address of one of them leads now, or null for any
 * other. What else it asked for (a range, a day, a view) comes along.
 */
export function exerciseAddress(metric: string | undefined, id: string | undefined, search: URLSearchParams): string | null {
    const next = new URLSearchParams(search);
    const preset = (key: string, value: string) => { if (!next.has(key)) next.set(key, value); };
    let item = id;
    switch (metric) {
        // PRs opened on a year of your heaviest sets.
        case "records": case "lifts": preset("show", "heaviest"); preset("range", "1Y"); break;
        case "volume": item = "strength"; preset("show", "volume"); break;
        case "cardio": item ??= "cardio"; break;
        default: return null;
    }
    const query = next.toString();
    return `/insights/exercises${item ? `/${encodeURIComponent(item)}` : ""}${query && `?${query}`}`;
}
