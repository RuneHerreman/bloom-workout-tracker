import { Link } from "react-router-dom";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import "../docs/docs.css";
import "./methods.css";

const REFERENCES: { text: string; url?: string }[] = [
    { text: "Foster C. et al. (2001). A new approach to monitoring exercise training. J Strength Cond Res 15:109–115.", url: "https://pubmed.ncbi.nlm.nih.gov/11708692/" },
    { text: "Banister E.W. (1991). Modeling elite athletic performance. In: Physiological Testing of Elite Athletes, pp. 403–424." },
    { text: "Morton R.H., Fitz-Clarke J.R., Banister E.W. (1990). Modeling human performance in running. J Appl Physiol 69:1171–1177.", url: "https://pubmed.ncbi.nlm.nih.gov/2246166/" },
    { text: "Edwards S. (1993). The Heart Rate Monitor Book." },
    { text: "TrainingPeaks. A coach's guide to ATL, CTL and TSB.", url: "https://www.trainingpeaks.com/coach-blog/a-coachs-guide-to-atl-ctl-tsb/" },
    { text: "Impellizzeri F.M. et al. (2020). Acute:chronic workload ratio: conceptual issues and fundamental pitfalls. Int J Sports Physiol Perform 15:907–913.", url: "https://pubmed.ncbi.nlm.nih.gov/32502973/" },
];

function Formula({ text, label }: { text: string; label: string }) {
    return <div className="docs-code"><pre tabIndex={0} aria-label={label}>{text}</pre></div>;
}

/** How Bloom works things out: every formula with its source. */
function MethodsPage() {
    const enabled = useFeature("trainingScience");
    if (!enabled) return <ModuleOffPage title="Training science" />;
    return (
        <div className="docs">
            <HeaderComponent title="Methods" subtitle="How Bloom works out your training load, and where the formulas come from" />
            <div className="docs-body">
                <nav className="docs-toc" aria-label="On this page">
                    <span className="docs-toc-title">On this page</span>
                    <a href="#load">Session load</a>
                    <a href="#fitness">Fitness, fatigue and form</a>
                    <a href="#ramp">How fast it changes</a>
                    <a href="#trimp">Cardio load (TRIMP)</a>
                    <a href="#references">References</a>
                </nav>
                <article className="docs-article">
                    <section id="load">
                        <h2>Session load</h2>
                        <p>Foster's session-RPE: how hard the whole session felt, from 0 (rest) to 10 (maximal), times its length. It works the same for lifting and cardio, so the two add up.</p>
                        <Formula label="Session load formula" text="load = session RPE × minutes" />
                        <p>An hour that felt like a 6 is a load of 360.</p>
                        <ul>
                            <li><b>When you rate:</b> Foster asks about 30 minutes after the session. Bloom asks when you finish, so ratings can come out a little higher; you can change them later in your <Link to="/logbook">logbook</Link>.</li>
                            <li><b>Cardio</b> counts the time you logged, or the moving time of the recorded activity when you left it out.</li>
                            <li><b>Strength</b> sessions don't record how long they took. Bloom estimates 3 minutes for every set, rest included. This is our own rule of thumb, not research: if your sets take longer, your load reads too low by about the same share every time, so the trend still holds.</li>
                            <li><b>Sessions without a rating or a time</b> are missing, not rest. A day with only such sessions leaves your averages where they were, and Bloom tells you how many there are.</li>
                        </ul>
                    </section>
                    <section id="fitness">
                        <h2>Fitness, fatigue and form</h2>
                        <p>Two averages of your daily load that forget at different speeds, after Banister's impulse-response model. Rest days count as 0.</p>
                        <Formula label="Fitness, fatigue and form formulas" text={"fitness = yesterday's fitness + (load − yesterday's fitness) / 42\nfatigue = yesterday's fatigue + (load − yesterday's fatigue) / 7\nform    = fitness − fatigue"} />
                        <p>42 and 7 days are the usual values; whoever runs your Bloom server can change them (<code>TrainingLoad:FitnessDays</code> and <code>TrainingLoad:FatigueDays</code>).</p>
                        <p>Both start at zero with your first rated session, so for the first four weeks fitness is still catching up with what you can already do. Bloom shows no form until then. "Fitness" here means the training you're used to: it isn't a measurement of how fit you are.</p>
                    </section>
                    <section id="ramp">
                        <h2>How fast it changes</h2>
                        <Formula label="Weekly change formula" text="last 7 days = fitness today − fitness 7 days ago" />
                        <p>It shows whether your training is building up or easing off. It doesn't tell you whether you'll get injured: research doesn't support reading that from how load changes (Impellizzeri et al. 2020), so Bloom doesn't.</p>
                    </section>
                    <section id="trimp">
                        <h2>Cardio load (TRIMP)</h2>
                        <p>For activities with a heart rate, TRIMP measures the load from your heart instead of your rating. It's shown next to the session load and isn't part of fitness or fatigue.</p>
                        <h3>Banister</h3>
                        <p>Used when Bloom knows your sex and your maximum and resting heart rate.</p>
                        <Formula label="Banister TRIMP formula" text={"HRr   = (average HR − resting HR) / (max HR − resting HR)\nmen   = minutes × HRr × 0.64 × e^(1.92 × HRr)\nwomen = minutes × HRr × 0.86 × e^(1.67 × HRr)"} />
                        <p>45 minutes at 150 bpm, with a resting heart rate of 50 and a maximum of 190, is 81 for a man.</p>
                        <h3>Edwards</h3>
                        <p>Used otherwise, with your <Link to="/profile/zones">heart-rate zones</Link>.</p>
                        <Formula label="Edwards TRIMP formula" text="zone 1 min × 1 + zone 2 min × 2 + zone 3 min × 3 + zone 4 min × 4 + zone 5 min × 5" />
                    </section>
                    <section id="references">
                        <h2>References</h2>
                        <ul className="methods-refs">
                            {REFERENCES.map(r => <li key={r.text}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.text}</a> : r.text}</li>)}
                        </ul>
                    </section>
                </article>
            </div>
        </div>
    );
}

export default MethodsPage;
