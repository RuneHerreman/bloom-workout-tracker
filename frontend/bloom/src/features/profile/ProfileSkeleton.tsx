import PageHeader from "../../components/ui/PageHeader.tsx";
import Skeleton, { SkeletonRows } from "../../components/general/Skeleton.tsx";
import {t} from "../../i18n/index.ts";

function ProfileSkeleton() {
    return (
        <div className="profile-page">
            <PageHeader title={t("Profile")} />
            <div className="page-body profile-body" role="status" aria-label={t("Loading profile")}>
                <div className="profile-rail"><Skeleton height="3rem" radius="var(--radius-lg)" /></div>
                <div className="profile-main"><SkeletonRows count={2} height="13rem" gap="var(--grid-gap)" /></div>
            </div>
        </div>
    );
}

export default ProfileSkeleton;
