import TestimonialCardComponent from "./TestimonialCardComponent.tsx";
import {t} from "../../../i18n/index.ts";

const testimonials = [
    {
        name: "Emma Vandenberghe",
        experience: t("2 years"),
        rating: 4,
        review: t("Bloom replaced 3 apps for me. Templates save hours weekly, and the per-set RIR logging is insanely detailed. Progress charts showed my bench plateau, fixed it in 3 weeks.")
    },
    {
        name: "Ilias Claeys",
        experience: t("1 year"),
        rating: 5,
        review: t("Finally a tracker that handles both squats and 10K runs without switching apps. Free? Sold. The volume analytics are better than my paid coach")
    },
    {
        name: "Noah Vandewalle Chang",
        experience: t("6 months"),
        rating: 4,
        review: t("Cardio distance and strength sets in one place is a game changer. Wish it had photo body progress, but logging is flawless for CrossFit WODs")
    },
    {
        name: "Leonard Minjauw",
        experience: t("1 year"),
        rating: 5,
        review: t("Logged 500+ sessions. 1RM estimates match my actual maxes perfectly. No ads, no subscriptions, cleaner than Strong or Hevy.")
    },
    {
        name: "Thibo Verhoye",
        experience: t("9 months"),
        rating: 5,
        review: t("Home gym + trail running covered perfectly. RIR tracking keeps me from overtraining. Graphs spotted my weak rear delts, now fixed.")
    },
    {
        name: "Mathieu Pinsart",
        experience: t("3 months"),
        rating: 4,
        review: t("Push/pull/legs templates are dead simple to reuse. Wish mobile had barcode scanner for equipment, but volume tracking is elite.")
    }
];

function TestimonialsComponent() {
    return (
        <section id="testimonials" className="general-main-section">
            <h2>{t("Don't take our word for it...")}</h2>
            <p>{t("Hear from some of our long-time users")}</p>
            <div id="testimonial-container">
                {testimonials.map((testimonial) => (
                    <TestimonialCardComponent
                        key={testimonial.name}
                        name={testimonial.name}
                        experience={testimonial.experience}
                        rating={testimonial.rating}
                        review={testimonial.review}
                    />
                ))}
            </div>
        </section>
    );
}

export default TestimonialsComponent;
