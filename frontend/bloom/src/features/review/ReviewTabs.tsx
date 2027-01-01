import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Segmented from "../../components/general/Segmented.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { prefetchRoute } from "../../routePrefetch.ts";
import { t } from "../../i18n/index.ts";

/** Review is two pages under one title: your week, and the leaderboard of the month. Without the leaderboard there's nothing to choose. */
export default function ReviewTabs({ value }: { value: "week" | "leaderboard" }) {
    const navigate = useNavigate();
    const leaderboardOn = useFeature("leaderboard");
    useEffect(() => { if (leaderboardOn) { prefetchRoute("/review"); prefetchRoute("/review/leaderboard"); } }, [leaderboardOn]);
    if (!leaderboardOn) return null;
    return (
        <div className="page-tabs">
            <Segmented label={t("Review")} tabs value={value} onChange={next => void navigate(`/review/${next}`, { replace: true })}
                options={[{ value: "week", label: t("Week") }, { value: "leaderboard", label: t("Leaderboard") }]} />
        </div>
    );
}
