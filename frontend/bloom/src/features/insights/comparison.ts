// How you compare (#326): every sentence on the card is made here, so comparison.test.ts can read all of them.
// Population averages only: no causal words, nothing about what will happen to this person.
import { locale, t } from "../../i18n/index.ts";
import { ageOn, standing, type NormSex } from "../../utils/norms.ts";
import type { LoggedWorkout } from "../logbook/api.ts";

export interface Comparison { key: "vo2" | "steps" | "strength"; label: string; value?: string; text: string; note?: string }

/** Training load's rule of thumb for one strength set, rest included (TrainingLoadOptions.MinutesPerSet). */
const MINUTES_PER_SET = 3;

/** The window the steps and strength lines average over. */
export const DAYS = 28;

export const CARD_TITLE = () => t("How you compare");
export const CARD_FOOTER = () => t("These are averages from large groups of people, not a statement about you.");

const num = (v: number, digits = 0) => v.toLocaleString(locale(), { maximumFractionDigits: digits });
const groupOf = (sex: NormSex, age: string) => (sex === "Male" ? t("men {age}", { age }) : t("women {age}", { age }));

export function vo2Line(value: number | null | undefined, sex: NormSex | null | undefined, birthDate: string | null | undefined, today: Date = new Date()): Comparison {
    const label = t("VO2 max");
    const age = birthDate ? ageOn(birthDate, today) : null;
    const shown = value == null ? undefined : `${num(value, 1)} ml/kg/min`;
    const line = (text: string): Comparison => ({ key: "vo2", label, value: shown, text });
    if (value == null) return line(t("No VO2 max yet. A watch or a GPS run of at least 5 km gives one."));
    if (!sex && age == null) return line(t("Add your sex and birth date to your profile to compare."));
    if (!sex) return line(t("Add your sex to your profile to compare."));
    if (age == null) return line(t("Add your birth date to your profile to compare."));
    const s = standing("vo2Max", value, sex, age);
    if (!s) return line(t("The table covers ages 20 to 79."));
    const group = groupOf(sex, s.ageLabel);
    if (s.below40) return line(t("Below the 40th percentile for {group}, the lowest the table gives.", { group }));
    if (s.percentile >= 95) return line(t("At or above the 95th percentile for {group}.", { group }));
    return line(t("Around percentile {percentile} for {group}.", { percentile: s.percentile, group }));
}

/** Steps a day where the lower risk levelled off (Paluch et al. 2022): under 60, and 60 and older. */
export const stepLevel = (age: number) => (age >= 60 ? { from: 6000, to: 8000 } : { from: 8000, to: 10000 });

export function stepsLine(days: readonly (number | null)[], birthDate: string | null | undefined, today: Date = new Date()): Comparison {
    const label = t("Steps");
    const known = days.filter((v): v is number => v != null);
    if (!known.length) return { key: "steps", label, text: t("No steps in the last 4 weeks.") };
    const value = t("{count} a day", { count: num(known.reduce((a, b) => a + b, 0) / known.length) });
    const note = t("Average of {count} days with steps in the last 4 weeks.", { count: known.length });
    const line = (text: string): Comparison => ({ key: "steps", label, value, text, note });
    const age = birthDate ? ageOn(birthDate, today) : null;
    if (age == null) return line(t("Add your birth date to your profile to see the level for your age."));
    if (age < 18) return line(t("The study only covers adults."));
    const level = stepLevel(age);
    const range = { from: num(level.from), to: num(level.to) };
    return line(age >= 60
        ? t("For people 60 and older, the lower risk of death seen with more steps levelled off at about {from} to {to} a day.", range)
        : t("For adults under 60, the lower risk of death seen with more steps levelled off at about {from} to {to} a day.", range));
}

export function strengthLine(minutesAWeek: number): Comparison {
    return {
        key: "strength", label: t("Strength training"), value: t("About {minutes} min a week", { minutes: num(minutesAWeek) }),
        text: t("In large studies, 30 to 60 minutes a week went with about 10 to 20% lower risk of death, heart disease and cancer. Above an hour it is unclear whether more goes with less."),
        note: t("An estimate: {count} minutes for every set in the last 4 weeks, rest included.", { count: MINUTES_PER_SET }),
    };
}

/** Minutes of strength training a week over the last 4 weeks, from the sets logged (warm-ups too, as training load counts). */
export function strengthMinutesAWeek(logs: readonly LoggedWorkout[], today: Date = new Date()): number {
    const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (DAYS - 1)).getTime();
    const sets = logs.filter(l => new Date(l.loggedAt).getTime() >= since)
        .flatMap(l => l.exercises).flatMap(e => e.sets).filter(s => s.type !== "Cardio").length;
    return (sets * MINUTES_PER_SET) / (DAYS / 7);
}
