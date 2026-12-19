import { Link } from "react-router-dom";
import Badge from "../../../components/ui/Badge.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import { t } from "../../../i18n/index.ts";
import { standing, type NormMetric, type NormSex } from "../../../utils/norms.ts";
import { usePeerProfile } from "../usePeer.ts";

function groupOf(sex: NormSex, ageLabel: string) {
    return sex === "Male" ? t("men {age}", { age: ageLabel }) : t("women {age}", { age: ageLabel });
}

/** Where a value sits for people of your age and sex: a small chip. Nothing when it's off or can't be worked out. */
export function PeerChip({ metric, value }: { metric: NormMetric; value: number | null | undefined }) {
    const peer = usePeerProfile();
    const s = peer && value != null ? standing(metric, value, peer.sex, peer.age) : null;
    if (!peer || !s) return null;
    const group = groupOf(peer.sex, s.ageLabel);
    if (s.below40) return <Badge tone="warn">{t("Bottom 40% for {group}", { group })}</Badge>;
    return <Badge tone={s.percentile >= 80 ? "accent" : undefined}>{t("Top {percent}% for {group}", { percent: 100 - s.percentile, group })}</Badge>;
}

/** The comparison under a metric chart: the chip and where it comes from. */
export function PeerCard({ metric, value, source }: { metric: NormMetric; value: number | null | undefined; source: string }) {
    const peer = usePeerProfile();
    const methods = useFeature("trainingScience");
    if (!peer || value == null || !standing(metric, value, peer.sex, peer.age)) return null;
    return (
        <Card as="section" className="metric-panel" aria-label={t("How you compare")}>
            <CardHeader title={t("How you compare")} />
            <p><PeerChip metric={metric} value={value} /></p>
            <p className="vo2-estimate-note">
                {t("The shaded band is the 40th to 80th percentile for your age and sex. {source}", { source })}
                {methods && <> <Link to="/methods#peer-norms">{t("About these tables")}</Link></>}
            </p>
        </Card>
    );
}
