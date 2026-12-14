import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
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

const INSIGHT_REFERENCES: typeof REFERENCES = [
    { text: "Benjamini Y., Hochberg Y. (1995). Controlling the false discovery rate. J R Stat Soc B 57:289–300." },
    { text: "Hopkins W.G. et al. (2009). Progressive statistics for studies in sports medicine and exercise science. Med Sci Sports Exerc 41:3–13.", url: "https://pubmed.ncbi.nlm.nih.gov/19092709/" },
    { text: "Robinson P.M. (1988). Root-N-consistent semiparametric regression. Econometrica 56:931–954." },
    { text: "Newey W.K., West K.D. (1987). A simple, positive semi-definite, heteroskedasticity and autocorrelation consistent covariance matrix. Econometrica 55:703–708." },
];

const VO2_REFERENCES: typeof REFERENCES = [
    { text: "Daniels J., Gilbert J. (1979). Oxygen Power: Performance Tables for Distance Runners." },
];

function Formula({ text, label }: { text: string; label: string }) {
    return <div className="docs-code"><pre tabIndex={0} aria-label={label}>{text}</pre></div>;
}

/** How Bloom works things out: every formula with its source. */
function MethodsPage() {
    const enabled = useFeature("trainingScience");
    const { insights, vo2MaxEstimate } = usePreferences().preferences.feedback;
    const vo2 = useFeature("cardio") && vo2MaxEstimate;
    // A link to one method ("How do we know?") lands on it: the router doesn't scroll to a hash itself.
    const { hash } = useLocation();
    useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash, enabled, insights, vo2]);
    if (!enabled) return <ModuleOffPage title="Training science" />;
    return (
        <div className="docs">
            <HeaderComponent title="Methods" subtitle="How Bloom works things out, and where the formulas come from" />
            <div className="docs-body">
                <nav className="docs-toc" aria-label="On this page">
                    <span className="docs-toc-title">On this page</span>
                    <a href="#load">Session load</a>
                    <a href="#fitness">Fitness, fatigue and form</a>
                    <a href="#ramp">How fast it changes</a>
                    <a href="#trimp">Cardio load (TRIMP)</a>
                    {vo2 && <a href="#vo2max">VO2 max estimate</a>}
                    {insights && <a href="#insights">Insights</a>}
                    <a href="#references">References</a>
                </nav>
                <article className="docs-article">
                    <section id="load">
                        <SectionHeader title="Session load" />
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
                        <SectionHeader title="Fitness, fatigue and form" />
                        <p>Two averages of your daily load that forget at different speeds, after Banister's impulse-response model. Rest days count as 0.</p>
                        <Formula label="Fitness, fatigue and form formulas" text={"fitness = yesterday's fitness + (load − yesterday's fitness) / 42\nfatigue = yesterday's fatigue + (load − yesterday's fatigue) / 7\nform    = fitness − fatigue"} />
                        <p>42 and 7 days are the usual values; whoever runs your Bloom server can change them (<code>TrainingLoad:FitnessDays</code> and <code>TrainingLoad:FatigueDays</code>).</p>
                        <p>Both start at zero with your first rated session, so for the first four weeks fitness is still catching up with what you can already do. Bloom shows no form until then. "Fitness" here means the training you're used to: it isn't a measurement of how fit you are.</p>
                    </section>
                    <section id="ramp">
                        <SectionHeader title="How fast it changes" />
                        <Formula label="Weekly change formula" text="last 7 days = fitness today − fitness 7 days ago" />
                        <p>It shows whether your training is building up or easing off. It doesn't tell you whether you'll get injured: research doesn't support reading that from how load changes (Impellizzeri et al. 2020), so Bloom doesn't.</p>
                    </section>
                    <section id="trimp">
                        <SectionHeader title="Cardio load (TRIMP)" />
                        <p>For activities with a heart rate, TRIMP measures the load from your heart instead of your rating. It's shown next to the session load and isn't part of fitness or fatigue.</p>
                        <h3>Banister</h3>
                        <p>Used when Bloom knows your sex and your maximum and resting heart rate.</p>
                        <Formula label="Banister TRIMP formula" text={"HRr   = (average HR − resting HR) / (max HR − resting HR)\nmen   = minutes × HRr × 0.64 × e^(1.92 × HRr)\nwomen = minutes × HRr × 0.86 × e^(1.67 × HRr)"} />
                        <p>45 minutes at 150 bpm, with a resting heart rate of 50 and a maximum of 190, is 81 for a man.</p>
                        <h3>Edwards</h3>
                        <p>Used otherwise, with your <Link to="/profile/body#zones">heart-rate zones</Link>.</p>
                        <Formula label="Edwards TRIMP formula" text="zone 1 min × 1 + zone 2 min × 2 + zone 3 min × 3 + zone 4 min × 4 + zone 5 min × 5" />
                    </section>
                    {vo2 && <section id="vo2max">
                        <SectionHeader title="VO2 max estimate" />
                        <p>Without a VO2 max from a watch, Bloom estimates it from your running with Daniels and Gilbert's formula (the VDOT tables). It takes your best efforts of 5 km and up from the last 90 days and shows the highest result.</p>
                        <Formula label="VO2 max estimate formula" text={"v        = speed in metres per minute\nt        = time in minutes\nVO2      = −4.60 + 0.182258 v + 0.000104 v²\n%max     = 0.8 + 0.1894393 e^(−0.012778 t) + 0.2989558 e^(−0.1932605 t)\nestimate = VO2 / %max"} />
                        <p>5 km in 25:00 gives about 38.3.</p>
                        <ul>
                            <li><b>It assumes a near all-out effort.</b> Easy runs read low, so only your best one counts.</li>
                            <li><b>Downhill runs read high.</b> Hills, heat and wind aren't corrected for.</li>
                            <li><b>It isn't a lab test.</b> It also rewards running economy: two people with the same VO2 max can get different numbers.</li>
                        </ul>
                    </section>}
                    {insights && <section id="insights">
                        <SectionHeader title="Insights" />
                        <p>Bloom looks for things that go together with how well you perform, in your own data of the last year. You're only ever compared with yourself. An insight isn't proof of a cause: you may sleep badly and lift badly because of the same stressful week.</p>
                        <h3 id="insights-strength">Strength</h3>
                        <p>For each lift, the best estimated one rep max of the day: the mean of the Epley and Brzycki formulas, counting your reps in reserve (none filled in counts as none left). Only sets of at most 10 reps count, for lifts you did on at least 8 days. A day more than about 20% away from the weeks around it is left out, as it was a light day or a typo.</p>
                        <h3 id="insights-volume">Volume</h3>
                        <p>For each lift, the weight times reps of its working sets that day. Volume is only compared with what you ate.</p>
                        <h3 id="insights-running">Running</h3>
                        <p>How far you run per heartbeat, shown as seconds per kilometre at the same heart rate. It takes runs of at least 10 minutes and 1 km with a heart rate. Hills, heat and wind aren't accounted for.</p>
                        <h3>What it's compared with</h3>
                        <ul>
                            <li><b>HRV and resting heart rate:</b> days when your 7-day mean was above your normal range, against the other days.</li>
                            <li><b>Sleep:</b> per hour more, last night and on average over three nights.</li>
                            <li><b>Check-in:</b> per point more, for each of the five questions.</li>
                            <li><b>Training load:</b> your fatigue of the day before, per one standard deviation more.</li>
                            <li><b>Time of day:</b> sessions later than your usual time, against earlier ones.</li>
                            <li><b>Food:</b> carbs and kcal of the day before, protein per kg over the week before, and weeks eating below your expenditure. Only complete food days count.</li>
                        </ul>
                        <h3>Leaving out your progress</h3>
                        <p>You get stronger over the months, and other things change along. So both your performance and what it's compared with are taken relative to their own trend: a line through the four weeks before and after each day, where nearby days weigh more. What's left is compared with a regression (Robinson 1988).</p>
                        <Formula label="Insight effect formula" text={"a = performance − its trend\nb = predictor − its trend\neffect = sum(a × b) / sum(b × b)"} />
                        <h3>When you get to see it</h3>
                        <p>Most of what looks like a pattern is chance. An insight has to pass all of these:</p>
                        <ul>
                            <li><b>Enough data:</b> at least 20 training days, and at least 8 in each group. All lifts of a day count as one.</li>
                            <li><b>Big enough to matter:</b> more than the smallest worthwhile change, 0.2 times how much you vary from day to day. For amounts, such as hours of sleep, that's the difference between a typical low and a typical high day (Hopkins et al. 2009).</li>
                            <li><b>Clearly not zero:</b> the 90% confidence interval, from resampling your training days 2,000 times, is entirely on one side of zero.</li>
                            <li><b>Not a lucky find:</b> who tries many comparisons always finds something. With the Benjamini–Hochberg procedure, at most 1 in 10 insights is expected to be a fluke.</li>
                        </ul>
                        <p>Nothing is stored. Every insight is worked out again from your latest data, so it can change or disappear.</p>
                    </section>}
                    <section id="references">
                        <SectionHeader title="References" />
                        <ul className="methods-refs">
                            {[...REFERENCES, ...(vo2 ? VO2_REFERENCES : []), ...(insights ? INSIGHT_REFERENCES : [])].map(r => <li key={r.text}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.text}</a> : r.text}</li>)}
                        </ul>
                    </section>
                </article>
            </div>
        </div>
    );
}

export default MethodsPage;
