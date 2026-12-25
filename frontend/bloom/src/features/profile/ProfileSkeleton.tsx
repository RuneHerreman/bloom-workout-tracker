import Card from "../../components/ui/Card.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import {t} from "../../i18n/index.ts";

function ProfileSkeleton() {
    return (
        <div className="profile-page">
            <PageHeader title={t("Profile")} />
            <div className="page-body profile-body" role="status" aria-label={t("Loading profile")}>
                <div className="profile-rail">
                    <Card className="profile-card profile-skeleton">
                        <Skeleton width="3rem" height="3rem" radius="50%" />
                        <Skeleton width="9rem" height="1.1rem" />
                        <Skeleton width="12rem" height="0.9rem" />
                    </Card>
                </div>
                <div className="profile-main">
                    {[0, 1].map(i => (
                        <Card key={i} className="profile-section profile-skeleton">
                            <Skeleton width="11rem" height="1.35rem" />
                            <div className="profile-grid">
                                <Skeleton height="2.5rem" radius="var(--radius-md)" />
                                <Skeleton height="2.5rem" radius="var(--radius-md)" />
                            </div>
                            <Skeleton height="2.5rem" radius="var(--radius-md)" />
                        </Card>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default ProfileSkeleton;
