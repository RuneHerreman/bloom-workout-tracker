/** "1:45" or "105" (minutes) → 105; null when it's neither. */
export function parseMinutes(text: string): number | null {
    const match = /^(?:(\d{1,2}):([0-5]\d)|(\d{1,4}))$/.exec(text.trim());
    if (!match) return null;
    return match[3] ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2]);
}

/** "01:30": a duration as the native time input wants it. */
export const formatClock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const formatMinutes = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
