import { Link } from "react-router-dom";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import DocsPage, { type DocsSection } from "../docs/DocsPage.tsx";
import { useLoad } from "../insights/metric/useLoad.ts";
import { getCriticalSpeed } from "../predictions/api.ts";
import { csComparison } from "../predictions/predictionText.ts";
import UnusualNightsSection from "./UnusualNightsSection.tsx";
import LastingChangesSection from "./LastingChangesSection.tsx";
import { SLEEP_TIMING_REFERENCES } from "./sleepTimingReferences.ts";
import "./methods.css";
import { settingPath } from "../settings/subjects.ts";
import {t} from "../../i18n/index.ts";

const REFERENCES: { text: string; url?: string }[] = [
    { text: "Foster C. et al. (2001). A new approach to monitoring exercise training. J Strength Cond Res 15:109–115.", url: "https://pubmed.ncbi.nlm.nih.gov/11708692/" },
    { text: "Banister E.W. (1991). Modeling elite athletic performance. In: Physiological Testing of Elite Athletes, pp. 403–424." },
    { text: "Morton R.H., Fitz-Clarke J.R., Banister E.W. (1990). Modeling human performance in running. J Appl Physiol 69:1171–1177.", url: "https://pubmed.ncbi.nlm.nih.gov/2246166/" },
    { text: "Edwards S. (1993). The Heart Rate Monitor Book." },
    { text: t("TrainingPeaks. A coach's guide to ATL, CTL and TSB."), url: "https://www.trainingpeaks.com/coach-blog/a-coachs-guide-to-atl-ctl-tsb/" },
    { text: "Impellizzeri F.M. et al. (2020). Acute:chronic workload ratio: conceptual issues and fundamental pitfalls. Int J Sports Physiol Perform 15:907–913.", url: "https://pubmed.ncbi.nlm.nih.gov/32502973/" },
];

const INSIGHT_REFERENCES: typeof REFERENCES = [
    { text: "Hopkins W.G. (2000). Measures of reliability in sports medicine and science. Sports Med 30:1–15.", url: "https://pubmed.ncbi.nlm.nih.gov/10907753/" },
    { text: "Benjamini Y., Hochberg Y. (1995). Controlling the false discovery rate. J R Stat Soc B 57:289–300." },
    { text: "Hopkins W.G. et al. (2009). Progressive statistics for studies in sports medicine and exercise science. Med Sci Sports Exerc 41:3–13.", url: "https://pubmed.ncbi.nlm.nih.gov/19092709/" },
    { text: "Craven J. et al. (2022). Effects of acute sleep loss on physical performance: a systematic review and meta-analysis. Sports Med 52:2669–2690.", url: "https://link.springer.com/article/10.1007/s40279-022-01706-y" },
    { text: "Robinson P.M. (1988). Root-N-consistent semiparametric regression. Econometrica 56:931–954." },
    { text: "Gelman A., Carlin J. (2014). Beyond power calculations: assessing type S (sign) and type M (magnitude) errors. Perspect Psychol Sci 9:641–651.", url: "https://pubmed.ncbi.nlm.nih.gov/26186114/" },
    { text: "Zhong H., Prentice R.L. (2008). Bias-reduced estimators and confidence intervals for odds ratios in genome-wide association studies. Biostatistics 9:621–634." },
    { text: "Pietilä J. et al. (2018). Acute effect of alcohol intake on cardiovascular autonomic regulation during the first hours of sleep in a large real-world sample of Finnish employees. JMIR Ment Health 5:e23.", url: "https://mental.jmir.org/2018/1/e23" },
    { text: "Gardiner C. et al. (2023). The effect of caffeine on subsequent sleep: a systematic review and meta-analysis. Sleep Med Rev 69:101764.", url: "https://pubmed.ncbi.nlm.nih.gov/36870101/" },
    { text: "Newey W.K., West K.D. (1987). A simple, positive semi-definite, heteroskedasticity and autocorrelation consistent covariance matrix. Econometrica 55:703–708." },
];

const CS_REFERENCES: typeof REFERENCES = [
    { text: "Jones A.M., Vanhatalo A. (2017). The 'critical power' concept: applications to sports performance with a focus on intermittent high-intensity exercise. Sports Med 47:65–78.", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5371646" },
    { text: "Smyth B., Muniz-Pumares D. (2020). Calculation of critical speed from raw training data in recreational marathon runners. Med Sci Sports Exerc 52:2637–2645.", url: "https://uhra.herts.ac.uk/id/eprint/8225/1/Calculation_of_Critical_Speed_from_Raw_Training.96275.pdf" },
];

const PEER_REFERENCES: typeof REFERENCES = [
    { text: "Cooper Institute, VO2 max percentile norms by age and sex (as published in Garmin owner manuals, VO2 Max. Standard Ratings).", url: "https://www8.garmin.com/manuals/webhelp/edge530/EN-US/GUID-1FBCCD9E-19E1-4E4C-BD60-1793B5B97EB3.html" },
    { text: "Paluch A.E. et al. (2022). Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts. Lancet Public Health 7:e219–e228.", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9289978" },
    { text: "Momma H. et al. (2022). Muscle-strengthening activities are associated with lower risk and mortality in major non-communicable diseases: a systematic review and meta-analysis of cohort studies. Br J Sports Med 56:755–763.", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9209691" },
];

const VO2_REFERENCES: typeof REFERENCES = [
    { text: "Daniels J., Gilbert J. (1979). Oxygen Power: Performance Tables for Distance Runners." },
];

const RECOVERY_REFERENCES: typeof REFERENCES = [
    { text: "Sousa et al. (2024). The importance of recovery in resistance training microcycle construction. J Hum Kinet 91:205–223.", url: "https://pubmed.ncbi.nlm.nih.gov/38689583/" },
    { text: "Morán-Navarro R. et al. (2017). Time course of recovery following resistance training leading or not to failure. Eur J Appl Physiol 117:2387–2399.", url: "https://pubmed.ncbi.nlm.nih.gov/28965198/" },
    { text: "Refalo M.C. et al. (2023). Influence of resistance training proximity-to-failure, determined by repetitions-in-reserve, on neuromuscular fatigue in resistance-trained males and females. Sports Med Open 9:10.", url: "https://link.springer.com/article/10.1186/s40798-023-00554-y" },
    { text: "Robinson Z.P. et al. (2025). The effect of resistance training proximity to failure on muscular adaptations and longitudinal fatigue in trained men. Int J Strength Cond 5(1).", url: "https://journal.iusca.org/index.php/Journal/article/view/393" },
    { text: "Pelland J.C. et al. (2024). The resistance training dose-response: meta-regressions exploring the effects of weekly volume and frequency on muscle hypertrophy and strength gain. SportRxiv preprint.", url: "https://sportrxiv.org/index.php/server/preprint/view/460" },
];

function Formula({ text, label }: { text: string; label: string }) {
    return <div className="docs-code"><pre tabIndex={0} aria-label={label}>{text}</pre></div>;
}

const OWN_REFERENCES: typeof REFERENCES = [
    { text: "Epley B. (1985). Poundage chart. Boyd Epley Workout." },
    { text: "Brzycki M. (1993). Strength testing: predicting a one-rep max from reps-to-fatigue. JOPERD 64:88–90." },
    { text: "Nuzzo J.L. et al. (2024). Maximal number of repetitions at percentages of the one repetition maximum: a meta-regression and moderator analysis of sex, age, training status, and exercise. Sports Med 54:303–321.", url: "https://pubmed.ncbi.nlm.nih.gov/37792272/" },
    { text: "Keytel L.R. et al. (2005). Prediction of energy expenditure from heart rate monitoring during submaximal exercise. J Sports Sci 23:289–297.", url: "https://pubmed.ncbi.nlm.nih.gov/15966347/" },
    { text: "American College of Sports Medicine (2018). ACSM's Guidelines for Exercise Testing and Prescription, 10th ed. Metabolic equations for walking and running." },
    { text: "Margaria R. et al. (1963). Energy cost of running. J Appl Physiol 18:367–370." },
    { text: "Ainsworth B.E. et al. (2011). Compendium of Physical Activities: a second update of codes and MET values. Med Sci Sports Exerc 43:1575–1581.", url: "https://pubmed.ncbi.nlm.nih.gov/21681120/" },
    { text: "Hall K.D. et al. (2011). Quantification of the effect of energy imbalance on bodyweight. Lancet 378:826–837.", url: "https://pubmed.ncbi.nlm.nih.gov/21872751/" },
    { text: "Mifflin M.D. et al. (1990). A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr 51:241–247." },
    { text: "Plews D.J. et al. (2013). Training adaptation and heart rate variability in elite endurance athletes. Sports Med 43:773–781." },
    { text: "Riegel P.S. (1981). Athletic records and human endurance. American Scientist 69:285–290." },
];

/** How Bloom works things out: every formula with its source. */
function MethodsPage() {
    const enabled = useFeature("trainingScience");
    const nutrition = useFeature("nutrition");
    const health = useFeature("healthData");
    const sickDays = useFeature("sickDays");
    const { insights, predictions, vo2MaxEstimate, sleepTiming, unusualNights, lastingChanges, peerComparison } = usePreferences().preferences.feedback;
    const vo2 = useFeature("cardio") && vo2MaxEstimate;
    const cardio = useFeature("cardio");
    const { data: cs } = useLoad(enabled && predictions && cardio ? "critical-speed" : null, getCriticalSpeed);
    if (!enabled) return <ModuleOffPage setting="trainingScience" title={t("Training science")} />;

    const sections: DocsSection[] = [
        ["one-rep-max", t("One rep max")],
        ["load", t("Session load")],
        ["fitness", t("Fitness, fatigue and form")],
        ["ramp", t("How fast it changes")],
        ["trimp", t("Cardio load (TRIMP)")],
        ["recovery", t("Muscle recovery")],
        ...(insights ? [["change-noise", t("Normal range")] as const] : []),
        ...(vo2 ? [["vo2max", t("VO2 max estimate")] as const] : []),
        ...(peerComparison ? [["peer-norms", t("Compared with others")] as const] : []),
        ...(nutrition ? [["expenditure", "Expenditure"] as const, ["what-if", t("What if")] as const, ["energy-balance", t("Energy balance")] as const] : []),
        ...(health ? [["readiness", "Readiness"] as const] : []),
        ...(health && unusualNights ? [["unusual-nights", t("Unusual nights")] as const] : []),
        ...(health && lastingChanges ? [["lasting-changes", t("Lasting changes")] as const] : []),
        ...(health && sleepTiming ? [["sleep-timing", t("Sleep timing")] as const] : []),
        ...(predictions ? [["predictions", "Predictions"] as const] : []),
        ...(insights ? [["insights", "Insights"] as const] : []),
        ["references", "References"],
    ];

    return (
        <DocsPage title={t("Methods")} subtitle={t("How Bloom works things out")} sections={sections}>
            <section id="one-rep-max">
                <SectionHeader title={t("One rep max")} />
                <p>{t("The most you could lift once, estimated from a set you did: the mean of two standard formulas, counting the reps you had left.")}</p>
                <Formula label={t("One rep max formulas")} text={t("reps    = reps done + reps in reserve\nEpley   = weight × (1 + reps / 30)\nBrzycki = weight × 36 / (37 − reps)")} />
                <p>{t("It's most reliable up to 10 reps. Past 15 Bloom gives no estimate.")}</p>
            </section>
            <section id="load">
                <SectionHeader title={t("Session load")} />
                <p>{t("Foster's session-RPE: how hard the whole session felt, from 0 (rest) to 10 (maximal), times its length. It works the same for lifting and cardio, so the two add up.")}</p>
                <Formula label={t("Session load formula")} text={t("load = session RPE × minutes")} />
                <p>{t("An hour that felt like a 6 is a load of 360.")}</p>
                <ul>
                    <li><b>{t("When you rate:")}</b>{" "}{t("Foster asks about 30 minutes after the session. Bloom asks when you finish, so ratings can come out a little higher; you can change them later in your")}{" "}<Link to="/logbook">{t("logbook")}</Link>.</li>
                    <li><b>{t("Cardio")}</b>{" "}{t("counts the time you logged, or the moving time of the recorded activity when you left it out.")}</li>
                    <li><b>{t("Strength")}</b>{" "}{t("sessions count the time from start to save. Without it, Bloom estimates 3 minutes for every set, rest included. That is our own rule of thumb, not research: if your sets take longer, your load reads too low by about the same share every time, so the trend still holds.")}</li>
                    <li><b>{t("Everyday activity")}</b>{" "}{t("you didn't rate gets its effort from the average heart rate, as a share of your heart rate reserve: 1 under 30%, 2 to 40%, 3 to 60%, 5 to 90% and 8 above. The classes are the ACSM's; the number for each is our own reading. Without a heart rate it adds nothing.")}</li>
                    <li><b>{t("Sessions without a rating or a time")}</b>{" "}{t("are missing, not rest. A day with only such sessions leaves your averages where they were, and Bloom tells you how many there are.")}</li>
                </ul>
            </section>
            <section id="fitness">
                <SectionHeader title={t("Fitness, fatigue and form")} />
                <p>{t("Two averages of your daily load that forget at different speeds, after Banister's impulse-response model. Rest days count as 0.")}</p>
                <Formula label={t("Fitness, fatigue and form formulas")} text={t("fitness = yesterday's fitness + (load − yesterday's fitness) / 42\nfatigue = yesterday's fatigue + (load − yesterday's fatigue) / 7\nform    = fitness − fatigue")} />
                <p>{t("42 and 7 days are the usual values; whoever runs your Bloom server can change them.")}</p>
                <p>{t("Both count from your first rated session. In the beginning they average the days there are, instead of pretending you did nothing before: that would show fatigue far above fitness for anyone who starts logging. Bloom shows form after four weeks, when the two have had time to differ. \"Fitness\" here means the training you're used to: it isn't a measurement of how fit you are.")}</p>
            </section>
            <section id="ramp">
                <SectionHeader title={t("How fast it changes")} />
                <Formula label={t("Weekly change formula")} text={t("last 7 days = fitness today − fitness 7 days ago")} />
                <p>{t("It shows whether your training is building up or easing off. It doesn't tell you whether you'll get injured: research doesn't support reading that from how load changes (Impellizzeri et al. 2020), so Bloom doesn't.")}</p>
            </section>
            <section id="trimp">
                <SectionHeader title={t("Cardio load (TRIMP)")} />
                <p>{t("For activities with a heart rate, TRIMP measures the load from your heart instead of your rating. It's shown next to the session load and isn't part of fitness or fatigue.")}</p>
                <h3>{t("Banister")}</h3>
                <p>{t("Used when Bloom knows your sex and your maximum and resting heart rate.")}</p>
                <Formula label={t("Banister TRIMP formula")} text={t("HRr   = (average HR − resting HR) / (max HR − resting HR)\nmen   = minutes × HRr × 0.64 × e^(1.92 × HRr)\nwomen = minutes × HRr × 0.86 × e^(1.67 × HRr)")} />
                <p>{t("45 minutes at 150 bpm, with a resting heart rate of 50 and a maximum of 190, is 81 for a man.")}</p>
                <p>{t("The formula climbs steeply, so intervals ask more than their average heart rate says. With time in your heart-rate zones Bloom works it out zone by zone, each at the middle of its zone, all moved by the same amount so that together they still give your average.")}</p>
                <h3>{t("Edwards")}</h3>
                <p>{t("Used otherwise, with your")}{" "}<Link to="/profile/body#zones">{t("heart-rate zones")}</Link>.</p>
                <Formula label={t("Edwards TRIMP formula")} text={t("zone 1 min × 1 + zone 2 min × 2 + zone 3 min × 3 + zone 4 min × 4 + zone 5 min × 5")} />
            </section>
            <section id="recovery">
                <SectionHeader title={t("Muscle recovery")} />
                <p>{t("How long a muscle needs after a session, in hours, from how much it did and how close to failure. Up next waits until a template's muscles are rested.")}</p>
                <Formula label={t("Muscle recovery formula")} text={t("sets   = sets as a main muscle + ½ × sets as a helper\nhours  = 36 when sets ≤ 3 and every set had 3+ reps in reserve\n       = 48 + 3 per set over 4 (at most +12)\n            + 12 at 1 rep in reserve or fewer\n       + 6 after a lower-body compound\n       at most 60\nFaster × 0.75, Slower × 1.25")} />
                <p>{t("2 sets of curls with 3 reps in reserve: biceps are rested after 36 h. 6 sets of squats to 1 rep in reserve: quads after 60 h.")}</p>
                <ul>
                    <li><b>{t("About 48 hours")}</b>{" "}{t("is how long strength and muscle function usually take to come back after a normal session (Sousa et al. 2024).")}</li>
                    <li><b>{t("Close to failure")}</b>{" "}{t("adds 24 to 48 hours (Morán-Navarro et al. 2017), and fatigue grows the closer sets get (Refalo et al. 2023). Over weeks of training the difference was smaller (Robinson et al. 2025), so Bloom adds 12 hours, not 48.")}</li>
                    <li><b>{t("Lower body")}</b>{" "}{t("compounds such as squats and deadlifts tend to take longer, so they get 6 hours more.")}</li>
                    <li><b>{t("Small or large muscles")}</b>{" "}{t("don't recover at clearly different speeds, so biceps and quads start from the same window.")}</li>
                    <li><b>{t("A helper muscle")}</b>{" "}{t("counts half a set. Pelland et al. (2024) found that counting indirect sets as ½ fits the research on volume best.")}</li>
                    <li><b>{t("Recovery speed")}</b>{" "}{t("shifts every window: Faster makes it 25% shorter, Slower 25% longer.")}{" "}<Link to={settingPath("recoverySpeed")}>{t("Change it in your settings")}</Link>.</li>
                    <li>{t("Warm-ups and cardio don't count. A set without reps in reserve counts as 2 in reserve.")}</li>
                </ul>
            </section>
            {insights && <section id="change-noise">
                <SectionHeader title={t("Normal range")} />
                <p>{t("Your numbers wobble from day to day. Bloom tells a real change from that wobble with Hopkins' typical error: how far your readings stray from their own trend over the last 90 days.")}</p>
                <Formula label={t("Normal range formula")} text={t("typical error = spread of your readings around a straight trend line\nclear change  = bigger than 2 × √2 × typical error")} />
                <p>{t("The √2 is there because a change is the difference of two noisy readings. Beyond that size, chance alone would produce it about 1 time in 20.")}</p>
                <ul>
                    <li><b>{t("It needs 8 readings")}</b>{" "}{t("in the last 90 days. With fewer, Bloom doesn't tag a change.")}</li>
                    <li><b>{t("Personal records")}</b>{" "}{t("are judged on the gain in estimated one rep max, against that lift's own noise.")}</li>
                    <li><b>{t("Within your normal range")}</b>{" "}{t("doesn't mean nothing happened. It means one change alone can't tell it apart from a normal wobble; a trend over weeks can.")}</li>
                </ul>
            </section>}
            {health && unusualNights && <UnusualNightsSection />}
            {health && lastingChanges && <LastingChangesSection />}
            {health && sleepTiming && <section id="sleep-timing">
                <SectionHeader title={t("Sleep timing")} />
                <p>{t("Two ways to look at when you sleep, not just how long. Both use the start and end of each sleep on your own clock, with the time zone it was recorded in.")}</p>
                <h3>{t("Sleep regularity")}</h3>
                <p>{t("The Sleep Regularity Index compares every minute of your last 14 nights with the same minute the day before: were you asleep, or awake, both times? 100 means every minute matches, 0 is what random sleep would give, and the lower it is, the more your sleep moves around from day to day.")}</p>
                <Formula label={t("Sleep Regularity Index formula")} text={t("SRI = 200 × minutes in the same state as 24 h before / minutes compared − 100")} />
                <ul>
                    <li><b>{t("Naps")}</b>{" "}{t("count as sleep, like any other minute you spent asleep. Time you were awake inside a sleep, when your source reports it, counts as awake.")}</li>
                    <li><b>{t("It needs 5 nights")}</b>{" "}{t("in the last 14, and no more than 2 missing in a row. Days without any sleep recorded are left out, not counted as awake.")}</li>
                    <li><b>{t("A shifted night")}</b>{" "}{t("costs less than you'd think: the hours you're awake on both days still match. Sleep that moves by an hour every other night scores about 83. Sleep that moves by 12 hours every other night goes below zero, to about −33.")}</li>
                    <li><b>{t("Your own mean")}</b>{" "}{t("is the average of this score over the last 60 days, so you're compared with yourself.")}</li>
                </ul>
                <p>{t("In about 61,000 people in the UK who wore a wrist device for a week, those with more regular sleep were less likely to die over the following years, and it predicted this at least as well as how long they slept (Windred et al. 2024). That is a difference between groups of people, not a prediction for you, and the link isn't a straight line (Cribb et al. 2023).")}</p>
                <h3>{t("Social jetlag")}</h3>
                <p>{t("The difference between the middle of your sleep on free days and on workdays, over the last 4 weeks (Wittmann et al. 2006). Bloom takes Saturday and Sunday mornings as free days, as it has no calendar yet. It uses the main sleep of each night only, so a nap doesn't move it, and it needs at least 3 workday and 2 weekend nights.")}</p>
                <Formula label={t("Social jetlag formula")} text={t("mid-sleep = halfway between falling asleep and waking\nsocial jetlag = |mean mid-sleep on free days − mean mid-sleep on workdays|")} />
                <p>{t("Bloom doesn't correct it for catching up on lost sleep, and it doesn't tell you when to sleep.")}</p>
            </section>}
            {peerComparison && <section id="peer-norms">
                <SectionHeader title={t("Compared with others")} />
                <p>{t("Bloom places your VO2 max in published tables for people of your sex and age, in 10-year bands from 20 to 79, and sets your steps and strength training beside large studies. Nothing is sent anywhere: the figures are part of the app.")}</p>
                <ul>
                    <li><b>{t("Percentiles")}</b>{" "}{t("The tables give the 40th, 60th, 80th and 95th percentile. Between them Bloom draws a straight line; below the 40th it says so rather than guessing.")}</li>
                    <li><b>{t("The shaded band")}</b>{" "}{t("on the chart runs from the 40th to the 80th percentile for your age and sex.")}</li>
                    <li><b>{t("It's a rough guide.")}</b>{" "}{t("The groups are broad, a watch estimate isn't a lab test, and a fit person can still sit low for their age. Compare with your own trend first.")}</li>
                    <li><b>{t("Off by default.")}</b>{" "}{t("Turn it on or off under Settings, Feedback. It needs your sex and birth date in your profile.")}</li>
                    <li><b>{t("Steps")}</b>{" "}{t("The card averages the days with steps in the last 4 weeks. In a meta-analysis of 15 cohorts, the lower risk of death seen with more steps levelled off at about 8,000 to 10,000 a day under age 60, and 6,000 to 8,000 from 60 on. These studies observed people, so they can't show that steps made the difference.")}</li>
                    <li><b>{t("Strength training")}</b>{" "}{t("The card counts 3 minutes for every set of the last 4 weeks. In a meta-analysis of 16 studies, 30 to 60 minutes a week went with about 10 to 20% lower risk of death, heart disease and cancer, and above an hour the picture is unclear. The studies relied on what people reported themselves, and their authors rate the certainty of the evidence very low.")}</li>
                </ul>
            </section>}
            {vo2 && <section id="vo2max">
                <SectionHeader title={t("VO2 max estimate")} />
                <p>{t("Without a VO2 max from a watch, Bloom estimates it from your running with Daniels and Gilbert's formula (the VDOT tables). It takes your best efforts of 3 km and up from the last 90 days and shows the highest result.")}</p>
                <Formula label={t("VO2 max estimate formula")} text={t("v        = speed in metres per minute\nt        = time in minutes\nVO2      = −4.60 + 0.182258 v + 0.000104 v²\n%max     = 0.8 + 0.1894393 e^(−0.012778 t) + 0.2989558 e^(−0.1932605 t)\nestimate = VO2 / %max")} />
                <p>{t("5 km in 25:00 gives about 38.3.")}</p>
                <ul>
                    <li><b>{t("It assumes a near all-out effort.")}</b>{" "}{t("Easy runs read low, so only your best one counts.")}</li>
                    <li><b>{t("Downhill runs read high.")}</b>{" "}{t("Hills, heat and wind aren't corrected for.")}</li>
                    <li><b>{t("It isn't a lab test.")}</b>{" "}{t("It also rewards running economy: two people with the same VO2 max can get different numbers.")}</li>
                </ul>
            </section>}
            {nutrition && <section id="expenditure">
                <SectionHeader title={t("Expenditure")} />
                <p>{t("What you burn in a day. It starts from a formula: your resting energy (Mifflin-St Jeor, or Katch-McArdle with a body fat reading) times a factor for how often you train.")}</p>
                <p>{t("Then your own data takes over. If you eat 2,400 kcal a day and your weight stays the same, you burn about 2,400.")}</p>
                <Formula label={t("Expenditure formula")} text={t("burned = average eaten − weight change per day × 7,700 kcal")} />
                <ul>
                    <li>{t("It looks at the last 21 days, and only at food days you logged in full.")}</li>
                    <li>{t("It needs 7 of those days and 6 weigh-ins. Until then it stays where it was.")}</li>
                    <li>{t("It moves at most 50 kcal a day, so one odd week doesn't swing it.")}</li>
                    <li>{t("When what you eat changes by 300 kcal a day or more for at least 5 days, a kilo or two of water comes or goes with it. Read as fat, that would be hundreds of kcal you don't burn. So Bloom goes back to the estimate from before the change, leaves out the first 8 days after it, and waits until there is enough new data.")}</li>
                </ul>
            </section>}
            {nutrition && <section id="what-if">
                <SectionHeader title={t("What if")} />
                <p>{t("Where your weight goes if you eat a steady amount. Each week the gap between what you eat and what you burn moves your weight.")}</p>
                <Formula label={t("What if formula")} text={t("weight change per week = (eaten − burned) × 7 ÷ 7,700 kcal per kg")} />
                <ul>
                    <li>{t("What you burn follows your weight: about 22 kcal a day for every kg lost or gained, so a deficit shrinks as you get lighter.")}</li>
                    <li>{t("It starts from your measured expenditure and what you weigh now: your weight trend, moved on for the days it trails behind a steady change. Without enough data, or with the expenditure estimate off, it uses the formula and says so.")}</li>
                    <li>{t("The band is one standard deviation: how much your weekly expenditure estimate and your weigh-ins have scattered lately. An expenditure error adds up week after week, so the band widens. With less than two weeks of data it is wide.")}</li>
                    <li>{t("More or fewer sessions change what you burn by what your own past sessions of that kind burned; without any, by a standard estimate (MET, usual length, your weight).")}</li>
                </ul>
            </section>}
            {nutrition && <section id="energy-balance">
                <SectionHeader title={t("Energy balance")} />
                <p>{t("What each day burns is added up from three parts, then compared with what you ate.")}</p>
                <Formula label={t("Daily burn formula")} text={t("burned = resting energy + 10% of what you ate + activity")} />
                <ul>
                    <li>{t("Activity is your wearable's active calories. Without them: your steps plus each logged workout, with a run's or walk's steps counted once.")}</li>
                    <li>{t("A workout uses the calories its device recorded. Without them, Keytel's equation with a heart rate; without that, its MET, duration and your weight.")}</li>
                    <li>{t("Running follows your speed (ACSM): about 1 kcal per kg for every km, at any pace.")}</li>
                    <li>{t("Walking and hiking follow your speed and the climb in the GPS file (ACSM walking equation). Cycling uses the Compendium's MET for your speed.")}</li>
                    <li>{t("Other activities, or no distance or time: one usual MET for the activity.")}</li>
                    <li>{t("When the expenditure estimate is reliable enough, every day is shifted so the average matches it.")}</li>
                    <li>{t("A week is a deficit below −100 kcal a day, a surplus above +100. It needs 4 days with complete food.")}</li>
                </ul>
            </section>}
            {health && <section id="readiness">
                <SectionHeader title={t("Readiness")} />
                <p>{t("Your last 7 days of HRV, resting heart rate and sleep, each against your own normal range: 60 days for the heart, 30 for sleep.")}</p>
                <ul>
                    <li><b>{t("Normal range:")}</b>{" "}{t("your average of the weeks before, plus or minus how much a 7-day average of yours usually varies. About two ordinary weeks in three fall inside. This week isn't part of the average it's compared with.")}</li>
                    <li><b>{t("Together:")}</b>{" "}{t("Bloom adds up how far each signal is from your average, towards its worse side, so a good night makes up for a slightly low HRV. Judged one by one, three signals would call most ordinary days off.")}</li>
                    <li><b>{t("Normal")}</b>{" "}{t("on most ordinary days,")}{" "}<b>{t("reduced")}</b>{" "}{t("when together they are lower than on about 9 in 10 ordinary days,")}{" "}<b>{t("low")}</b>{" "}{t("when that goes for about 49 in 50 and at least two signals are outside their range.")}</li>
                    <li>{t("One unusual day is left out. With fewer than 14 days of readings a signal doesn't count yet.")}</li>
                    {sickDays && <li>{t("Days you marked as sick don't count towards your normal range.")}</li>}
                    <li><b>{t("Swings:")}</b>{" "}{t("how much your HRV swings from day to day (the coefficient of variation of ln RMSSD over 7 days) is compared with the usual of your last 60 days in the same way. When it is above, the card names it as a reason. It doesn't change normal, reduced or low: it isn't shown that it predicts performance. One unusual day on its own doesn't count, and with fewer than 14 days of readings there is no comparison.")}</li>
                </ul>
            </section>}
            {predictions && <section id="predictions">
                <SectionHeader title={t("Predictions")} />
                <h3>{t("Race times")}</h3>
                <p>{t("Riegel's formula, from your best efforts of 5 km and up in the last 12 weeks, to at most four times the distance.")}</p>
                <Formula label={t("Riegel formula")} text={t("time = known time × (distance / known distance)^1.06")} />
                <p>{t("When two of your own distances show that you slow down more or less than that, Bloom uses your number instead of 1.06.")}</p>
                <h3 id="critical-speed">{t("Critical speed")}</h3>
                <p>{t("The pace you can hold steadily, and D′: the distance you can run above it before you're spent. It comes from your best efforts of 2 to 15 minutes in the last 12 weeks (in practice your fastest 1 km, 1 mile, 3 km and 2 mile), one per run: the fast kilometre inside a fast 3 km isn't an effort of its own. It needs at least two, the longest at least twice as long as the shortest.")}</p>
                <Formula label={t("Critical speed formula")} text={t("distance = critical speed × time + D′")} />
                <p>{t("Distance is fitted against time, not the other way round: the time is what you measured exactly, and the distance is what the line has to get right. Some common ways of fitting it don't do this and give different numbers.")}</p>
                <ul>
                    <li><b>{t("Provisional")}</b>{" "}{t("when the standard error of critical speed is more than 2%, when there are only two efforts and so no error to measure, or when D′ is outside 50 to 500 m: then some of the efforts weren't all-out.")}</li>
                    <li><b>{t("How it compares with Riegel:")}</b>{" "}{cs?.data?.comparisons.length
                        ? cs.data.comparisons.map(c => csComparison(c)).join(" ")
                        : t("there aren't enough 5 km and 10 km records of yours yet to compare them.")}</li>
                </ul>
                <h3>{t("Lifts")}</h3>
                <p>{t("A line through your last 12 weeks that flattens out over time, as progress does. It takes at least 8 sessions over 8 weeks and never looks further than 12 weeks ahead. The band is where 8 in 10 sessions should land.")}</p>
                <p>{t("The typical error comes from trying the same prediction on your past and seeing how far off it was.")}</p>
            </section>}
            {insights && <section id="insights">
                <SectionHeader title={t("Insights")} />
                <p>{t("Bloom looks for things that go together with how well you perform, in your own data of the last year. You're only ever compared with yourself. An insight isn't proof of a cause: you may sleep badly and lift badly because of the same stressful week.")}</p>
                <h3 id="insights-strength">{t("Strength")}</h3>
                <p>{t("For each lift, the best estimated one rep max of the day: the mean of the Epley and Brzycki formulas, counting your reps in reserve (none filled in counts as none left). Only sets of at most 10 reps count, for lifts you did on at least 8 days. A day more than about 20% away from the weeks around it is left out, as it was a light day or a typo.")}</p>
                <p>{t("Where you note reps in reserve on at least 8 days of a lift, only sets with at most 3 in reserve count, and a day without one isn't used. A set far from failure says little about what you could lift that day (reps in reserve are misjudged by about a rep, more the further from failure), and an easy day isn't a weak day. Where you rarely note it, every set counts.")}</p>
                <p>{t("A lift you did on at least 20 days with sets of up to 5 reps and 20 days with 6 to 10 is compared within each of those two: heavy days with heavy days, light with light. The formulas read low and high reps a few percent apart, so a light day would look weaker, and if you go heavy after a good night, sleep would seem to matter when it was only the formula.")}</p>
                <h3 id="insights-volume">{t("Volume")}</h3>
                <p>{t("For each lift, the weight times reps of its working sets that day. Volume is only compared with what you ate.")}</p>
                <h3 id="insights-running">{t("Running")}</h3>
                <p>{t("How fast you run for the effort: your speed per share of your heart rate reserve (from your resting to your maximum heart rate), shown as seconds per kilometre at the same heart rate. Just running faster or slower doesn't change it; running faster for the same effort does. It needs a resting heart rate (from your heart-rate zones or a device) and a maximum one, and takes runs of at least 10 minutes and 1 km with a heart rate. Hills and wind aren't accounted for.")}</p>
                <h3 id="insights-nights">{t("Your nights")}</h3>
                <p>{t("Bloom also looks at what goes together with your nights, in the same way. The unit is the night, dated by the morning it ends, and it's compared with the day before: the alcohol you logged (per 10 g), caffeine after 14:00 (per 100 mg), the hours between your last food entry and falling asleep, a session that ended within 3 hours of falling asleep, your steps (per 2,000), and your movement outside training (per 30 active minutes). Nothing else is tried. Food only counts on complete food days, and the times only when every entry of the day has one.")}</p>
                <p>{t("The same checks apply, with training fatigue taken out as well. The rate is stricter, at most 1 in 50 instead of 1 in 20: with a night every day, two weeks in a row share nearly all of their data, so asking for them again protects less. In simulations of people without any link, about 1 in 20 saw an insight about their nights in a whole year of weekly looks. An 8% lower HRV for 20 g of alcohol was found for every simulated person, with about 9 in 10 intervals around the real size.")}</p>
                <h3 id="insights-night-hrv">{t("Night: HRV")}</h3>
                <p>{t("The natural log of your overnight RMSSD from the device that measured it on most days, so an effect is a percentage. Devices measure on their own scale and aren't mixed. Within the same people, drinking days went with a lower HRV in the first hours of sleep than their sober days (Pietilä et al. 2018).")}</p>
                <h3 id="insights-night-resting-hr">{t("Night: resting heart rate")}</h3>
                <p>{t("The natural log of your resting heart rate of the morning, so an effect is a percentage. A lower one counts as the better night.")}</p>
                <h3 id="insights-night-sleep">{t("Night: sleep")}</h3>
                <p>{t("The natural log of the minutes you were asleep. A sleep that ends after noon is a nap and doesn't count as the night. In a meta-analysis of 24 studies caffeine went with about 45 minutes less sleep (Gardiner et al. 2023). Sleep stages aren't used: wearables measure them poorly.")}</p>
                <h3>{t("What it's compared with")}</h3>
                <ul>
                    <li><b>{t("HRV and resting heart rate:")}</b>{" "}{t("how far your 7-day mean was from your normal, as on the readiness card: per one standard deviation higher, in % for HRV and in bpm for resting heart rate. Days without enough readings for that are left out.")}</li>
                    <li><b>{t("Sleep:")}</b>{" "}{t("per hour more, last night and on average over three nights.")}</li>
                    <li><b>{t("Check-in:")}</b>{" "}{t("per point more, for each of the five questions.")}</li>
                    <li><b>{t("Training load:")}</b>{" "}{t("your fatigue of the day before, per one standard deviation more.")}</li>
                    <li><b>{t("Weather:")}</b>{" "}{t("per 5 °C warmer it felt at the start of your runs (from Open-Meteo).")}</li>
                    <li><b>{t("Time of day:")}</b>{" "}{t("sessions later than your usual time, against earlier ones.")}</li>
                    <li><b>{t("Movement:")}</b>{" "}{t("per 30 active minutes more on the day before. The time you logged as cardio training is taken off, so it's about the rest of your day.")}</li>
                    <li><b>{t("Food:")}</b>{" "}{t("carbs and kcal of the day before, protein per kg over the week before, and weeks eating below your expenditure. Only complete food days count.")}</li>
                </ul>
                <h3>{t("Leaving out your progress")}</h3>
                <p>{t("You get stronger over the months, and other things change along. So both your performance and what it's compared with are taken relative to their own trend: a line through the four weeks before and after each day, where nearby days weigh more. What's left is compared with a regression (Robinson 1988).")}</p>
                <Formula label={t("Insight effect formula")} text={t("a = performance − its trend\nb = predictor − its trend\neffect = sum(a × b) / sum(b × b)")} />
                <p>{t("The weekend is taken out as well. A heavy Saturday after a long Friday night would otherwise look like a link with sleep, so weekend days are only compared with weekend days, and weekdays with weekdays.")}</p>
                <h3>{t("When you get to see it")}</h3>
                <p>{t("Most of what looks like a pattern is chance. An insight has to pass all of these:")}</p>
                <ul>
                    <li><b>{t("Enough data:")}</b>{" "}{t("at least 20 training days, and at least 8 in each group. All lifts of a day count as one.")}</li>
                    <li><b>{t("Big enough to matter:")}</b>{" "}{t("more than the smallest worthwhile change, 0.2 times how much you vary from day to day. For amounts, such as hours of sleep, that's the difference between a typical low and a typical high day (Hopkins et al. 2009).")}</li>
                    <li><b>{t("Clearly not zero:")}</b>{" "}{t("the 90% confidence interval, from resampling your training days 2,000 times, is entirely on one side of zero.")}</li>
                    <li><b>{t("Not a lucky find:")}</b>{" "}{t("who tries many comparisons always finds something. With the Benjamini–Hochberg procedure, at most 1 in 20 insights of a week is expected to be a fluke.")}</li>
                    <li><b>{t("Twice in a row:")}</b>{" "}{t("it passed last week as well, and pointed the same way. Then it's an early sign; after 8 weeks in a row it's steady.")}</li>
                </ul>
                <h3 id="insights-too-big">{t("When it's probably smaller")}</h3>
                <p>{t("A link that only just passed is usually smaller than it looks: only links far enough from zero are shown, so one near the threshold was often helped by chance (Gelman and Carlin 2014). Bloom works out which real size would, among results that pass, give what you saw on average (Zhong and Prentice 2008). When that is at least a fifth smaller, \"How do we know?\" says so. In simulations a real 0.5% per hour sleep link was flagged for 7 in 10 people who saw it, a 1.5% one for none. The number shown stays as it was measured.")}</p>
                <h3 id="insights-load">{t("Training load")}</h3>
                <p>{t("Heavy weeks can shorten sleep, lower HRV and weaken lifts all at once. So the training fatigue of the day before is taken out of both the performance and what it is compared with, before the two are compared. It is the only thing taken out, chosen in advance: adjusting for more (check-in answers, other predictors) can hide a real link. Unless training load is known on at least 9 in 10 of the days compared, nothing is taken out, as the other days would have to be left out. When several predictors say about the same, such as last night's and three nights' sleep, only the surest one per topic is shown.")}</p>
                <h3 id="insights-readiness">{t("Low readiness days")}</h3>
                <p>{t("Whether your lifts differ on days Bloom marked your readiness as low: the same rule that holds back suggested weights (your signals together well below normal, or a check-in clearly below your normal). It checks whether that rule fits you. It's one more comparison like the others, and only tested with at least 8 low days and 8 other days. With weight suggestions on, only lifts where you note reps in reserve are compared: otherwise a held-back weight would look like a weaker day.")}</p>
                <h3 id="insights-awake">{t("Hours awake")}</h3>
                <p>{t("There is no insight about hours awake before a session. In sleep-deprivation studies performance falls by about 0.4% per hour awake, but on an ordinary day hours awake is nearly the same as the time of day: in simulated people who wake within an hour or so of their usual time, the two go together with a correlation above 0.7. They can't be told apart, and time of day is already covered.")}</p>
                <h3 id="insights-detectable">{t("What nothing found can mean")}</h3>
                <p>{t("Nothing found doesn't mean there is no link. For every pair without an insight Bloom works out the smallest link your data could have found: with 80% chance, from the noise in your days and how much the predictor varied. It is careful: it uses the strictest threshold of the procedure above, so the real limit is a little lower.")}</p>
                <p>{t("Realistic links are small. Acute sleep loss lowered strength by about 2.85% in a meta-analysis of 77 studies (Craven et al. 2022), about as much as a one rep max estimate varies from day to day. With a year of data, \"nothing found\" often means \"not enough data yet\".")}</p>
                <h3>{t("Once a week")}</h3>
                <p>{t("Insights are worked out from your data up to last Sunday, so they stay the same all week. Every week is another chance for a fluke to slip through, which is why the two rules above are strict: in simulations of people without any real pattern, fewer than 1 in 10 ever saw an insight in a whole year. Over three years about 3 in 10 saw an early sign, but fewer than 1 in 10 a steady one. That's why an early sign says so.")}</p>
                <p>{t("Nothing is stored. Every insight is worked out again from your data, so it can change or disappear.")}</p>
            </section>}
            <section id="references">
                <SectionHeader title={t("References")} />
                <ul className="methods-refs">
                    {[...REFERENCES, ...RECOVERY_REFERENCES, ...OWN_REFERENCES, ...(vo2 ? VO2_REFERENCES : []), ...(peerComparison ? PEER_REFERENCES : []), ...(predictions && cardio ? CS_REFERENCES : []), ...(health && sleepTiming ? SLEEP_TIMING_REFERENCES : []), ...(insights ? INSIGHT_REFERENCES : [])].map(r => <li key={r.text}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.text}</a> : r.text}</li>)}
                </ul>
            </section>
        </DocsPage>
    );
}

export default MethodsPage;
