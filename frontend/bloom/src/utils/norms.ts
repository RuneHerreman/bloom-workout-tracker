// Where a number sits against people of your age and sex (published reference tables, bundled; nothing leaves the device).
// Add a metric here with its table and source, then show it with <PeerChip>.

export type NormSex = "Male" | "Female";

/** Cut points of the 40th, 60th, 80th and 95th percentile, in the metric's unit. */
type Cuts = readonly [p40: number, p60: number, p80: number, p95: number];
const PERCENTILES = [40, 60, 80, 95] as const;

/** VO2 max (ml/kg/min) by age band (lower edge of each 10-year band, 20-79) and sex. Cooper Institute norms as reprinted by Garmin. */
const VO2_MAX: Record<NormSex, Record<number, Cuts>> = {
    Male: {
        20: [41.7, 45.4, 51.1, 55.4], 30: [40.5, 44, 48.3, 54], 40: [38.5, 42.4, 46.4, 52.5],
        50: [35.6, 39.2, 43.4, 48.9], 60: [32.3, 35.5, 39.5, 45.7], 70: [29.4, 32.3, 36.7, 42.1],
    },
    Female: {
        20: [36.1, 39.5, 43.9, 49.6], 30: [34.4, 37.8, 42.4, 47.4], 40: [33, 36.3, 39.7, 45.3],
        50: [30.1, 33, 36.7, 41.1], 60: [27.5, 30, 33, 37.8], 70: [25.9, 28.1, 30.9, 36.7],
    },
};

export type NormMetric = "vo2Max";
const TABLES: Record<NormMetric, Record<NormSex, Record<number, Cuts>>> = { vo2Max: VO2_MAX };

/** Who a table covers: 20 to 79. Outside it there's nothing honest to compare with. */
export function ageBand(age: number): number | null {
    if (!Number.isFinite(age) || age < 20 || age >= 80) return null;
    return Math.floor(age / 10) * 10;
}

export function ageOn(birthDate: string, today: Date = new Date()): number | null {
    const [y, m, d] = birthDate.split("-").map(Number);
    if (!y || !m || !d) return null;
    let age = today.getFullYear() - y;
    if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
    return age;
}

export interface Standing {
    /** 0-100, how many people of your age and sex you're ahead of. The tables only know 40 and up, so below 40 it is "40 or less". */
    percentile: number;
    below40: boolean;
    /** The 25th-75th style range people call typical: 40th to 80th percentile. */
    typical: { from: number; to: number };
    ageLabel: string;
}

export function standing(metric: NormMetric, value: number, sex: NormSex | null | undefined, age: number | null): Standing | null {
    if (!sex || age == null || !Number.isFinite(value)) return null;
    const band = ageBand(age);
    const cuts = band == null ? undefined : TABLES[metric][sex][band];
    if (band == null || !cuts) return null;
    const ageLabel = `${band}–${band + 9}`;
    const typical = { from: cuts[0], to: cuts[2] };
    if (value < cuts[0]) return { percentile: 40, below40: true, typical, ageLabel };
    if (value >= cuts[3]) return { percentile: 95, below40: false, typical, ageLabel };
    for (let i = 0; i < cuts.length - 1; i++) {
        if (value < cuts[i + 1]) {
            const share = (value - cuts[i]) / (cuts[i + 1] - cuts[i]);
            return { percentile: Math.round(PERCENTILES[i] + share * (PERCENTILES[i + 1] - PERCENTILES[i])), below40: false, typical, ageLabel };
        }
    }
    return null;
}

/** The range band for a chart, without needing a value. */
export function typicalRange(metric: NormMetric, sex: NormSex | null | undefined, age: number | null): { from: number; to: number } | null {
    if (!sex || age == null) return null;
    const band = ageBand(age);
    const cuts = band == null ? undefined : TABLES[metric][sex][band];
    return cuts ? { from: cuts[0], to: cuts[2] } : null;
}
