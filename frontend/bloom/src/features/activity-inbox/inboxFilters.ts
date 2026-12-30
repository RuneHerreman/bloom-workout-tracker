/** How the inbox names an activity's kind and the app it came from (also the values its filters offer). */
export const KIND_LABELS: Record<string, string> = {
    running: "Running", cycling: "Cycling", walking: "Walking", swimming: "Swimming", strength: "Strength", other: "Other",
};

const SOURCE_LABELS: Record<string, string> = { "google-health": "Google Health", strava: "Strava", "intervals-icu": "intervals.icu" };
export const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;
