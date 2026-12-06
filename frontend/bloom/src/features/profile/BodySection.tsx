import LogWeightButton from "../body/LogWeightButton.tsx";
import type { Sex } from "../auth/api.ts";
import { localToday, formatEntryDate, type BodyEntry } from "../body/api.ts";

interface BodySectionProps {
    weight: number;
    height: number;
    birthDate: string;
    sex: Sex | "";
    activeDays: number;
    lastWeighIn: BodyEntry | null;
    setHeight: (v: number) => void;
    setBirthDate: (v: string) => void;
    setSex: (v: Sex | "") => void;
    setActiveDays: (v: number) => void;
    handleLogged: (entry: BodyEntry) => void;
}

const SEXES: { value: Sex | ""; label: string }[] = [
    { value: "Male", label: "Male" },
    { value: "Female", label: "Female" },
    { value: "", label: "Not set" },
];

const ACTIVE_DAYS = [0, 1, 2, 3, 4, 5, 6, 7];

function BodySection({
    weight, height, birthDate, sex, activeDays, lastWeighIn,
    setHeight, setBirthDate, setSex, setActiveDays, handleLogged,
}: BodySectionProps) {
    return (
        <section className="profile-section" id="body">
            <div className="profile-section-head">
                <h2 className="profile-section-title">Body</h2>
                <p className="profile-section-desc">Used for calorie and macro targets. Weight comes from your body log.</p>
            </div>
            <div className="profile-grid">
                <div className="profile-field">
                    <span className="profile-field-label">Weight</span>
                    <div className="profile-weight">
                        <p className="profile-weight-value">
                            <b>{weight.toLocaleString("en-GB", { maximumFractionDigits: 2 })} kg</b>
                            {lastWeighIn && (
                                <span>{lastWeighIn.date === localToday() ? "logged today" : `logged ${formatEntryDate(lastWeighIn.date)}`}</span>
                            )}
                        </p>
                        <LogWeightButton onLogged={handleLogged} />
                    </div>
                </div>
                <div className="profile-field">
                    <label htmlFor="height">Height</label>
                    <span className="profile-unit">
                        <input type="number" id="height" value={height} min={1} max={300} onChange={e => setHeight(Number(e.target.value))} />
                        <span aria-hidden>cm</span>
                    </span>
                </div>
                <div className="profile-field">
                    <label htmlFor="birthDate">Date of birth</label>
                    <input type="date" id="birthDate" value={birthDate} max={new Date().toISOString().split("T")[0]} onChange={e => setBirthDate(e.target.value)} />
                </div>
                <div className="profile-field">
                    <span className="profile-field-label" id="sexLabel">Sex</span>
                    <div className="profile-segmented" role="radiogroup" aria-labelledby="sexLabel">
                        {SEXES.map(s => (
                            <button key={s.label} type="button" role="radio" aria-checked={sex === s.value}
                                className={sex === s.value ? "active" : undefined} onClick={() => setSex(s.value)}>
                                {s.label}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="profile-field profile-field-wide">
                    <span className="profile-field-label" id="activeDaysLabel">Active days per week <span className="profile-label-hint">your training goal</span></span>
                    <div className="profile-segmented" role="radiogroup" aria-labelledby="activeDaysLabel">
                        {ACTIVE_DAYS.map(d => (
                            <button key={d} type="button" role="radio" aria-checked={activeDays === d}
                                className={activeDays === d ? "active" : undefined} onClick={() => setActiveDays(d)}>
                                {d}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}

export default BodySection;
