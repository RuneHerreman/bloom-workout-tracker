/** "1:45" or "105" (minutes) → 105; null when it's neither. */
export function parseMinutes(text: string): number | null {
    const match = /^(?:(\d{1,2}):([0-5]\d)|(\d{1,4}))$/.exec(text.trim());
    if (!match) return null;
    return match[3] ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2]);
}

export const formatMinutes = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
