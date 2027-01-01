const SPELLING: Record<string, string> = { kg: "Kg", lbs: "Lbs", km: "Km", miles: "Miles" };

/** The API only takes "Kg", "Lbs", "Km" and "Miles"; blank sets use lower case ("kg"), which it would refuse. */
export const apiUnit = <T extends string | null>(unit: T): T => (unit ? (SPELLING[unit.toLowerCase()] ?? unit) as T : unit);
