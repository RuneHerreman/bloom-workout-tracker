import Skeleton from "../../components/general/Skeleton.tsx";

function ProfileSkeleton() {
    return (
        <div className="profile-page">
            <header className="page-header">
                <div className="page-header-titles"><h1>Profile</h1></div>
            </header>
            <div className="profile-body" role="status" aria-label="Loading profile">
                <div className="profile-rail">
                    <div className="profile-card profile-skeleton">
                        <Skeleton width="3rem" height="3rem" radius="50%" />
                        <Skeleton width="9rem" height="1.1rem" />
                        <Skeleton width="12rem" height="0.9rem" />
                    </div>
                </div>
                <div className="profile-main">
                    {[0, 1].map(i => (
                        <div key={i} className="profile-section profile-skeleton">
                            <Skeleton width="11rem" height="1.35rem" />
                            <div className="profile-grid">
                                <Skeleton height="2.5rem" radius="var(--radius-md)" />
                                <Skeleton height="2.5rem" radius="var(--radius-md)" />
                            </div>
                            <Skeleton height="2.5rem" radius="var(--radius-md)" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default ProfileSkeleton;
