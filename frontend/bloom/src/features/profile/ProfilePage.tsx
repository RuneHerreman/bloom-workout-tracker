import { useState, useEffect, useRef, useMemo } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import { Save } from "../../components/icons/index.tsx";
import { readOpenReadOnly } from "../logbook/logViewPref.ts";
import { getMe, updateMe, updateSex, changePassword, deleteMe } from "../auth/api.ts";
import { getBody, type BodyEntry } from "../body/api.ts";
import type { Sex, User } from "../auth/api.ts";
import { useAuth } from "../../context/AuthContext.tsx";
import { useShortcut } from "../../hooks/useShortcut.ts";
import PageHeader from "../../components/ui/PageHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import { getStravaStatus, getStravaAuthUrl, disconnectStrava, importStravaHistory } from "../strava/api.ts";
import type { StravaStatus } from "../strava/api.ts";
import ExportOverlay from "../export/ExportOverlay.tsx";
import SettingsSection from "../settings/SettingsSection.tsx";
import HealthImportCard from "../health/HealthImportCard.tsx";
import LanguageSection from "../settings/LanguageSection.tsx";
import ZonesSection from "../zones/ZonesSection.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import TestEmailSection from "../settings/TestEmailSection.tsx";
import ProfileSkeleton from "./ProfileSkeleton.tsx";
import ProfileRail from "./ProfileRail.tsx";
import AccessTokensSection from "./AccessTokensSection.tsx";
import AccountSection from "./AccountSection.tsx";
import BodySection from "./BodySection.tsx";
import AppsSection from "./AppsSection.tsx";
import TrainingSection from "./TrainingSection.tsx";
import DeleteAccountDialog from "./DeleteAccountDialog.tsx";
import { MOVED, SECTIONS, type SectionId } from "./profileSections.tsx";
import "../../assets/css/profile-shared.css";
import "./profile.css";
import {t} from "../../i18n/index.ts";

function ProfilePage() {
    const { logout } = useAuth();
    const location = useLocation();
    const search = useMemo(() => new URLSearchParams(location.search), [location.search]);
    const { section: sectionParam } = useParams<{ section?: string }>();
    const requested = sectionParam ?? (search.has("strava") || search.has("google-health") ? "connections" : "account");
    const moved = MOVED[requested];
    const section: SectionId = SECTIONS.some(s => s.id === requested) ? requested as SectionId : "account";

    // Heart-rate zones belong to Cardio & routes: hidden from the rail while that module is off (the address says so).
    const cardio = useFeature("cardio");
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);

    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [birthDate, setBirthDate] = useState("");
    const [weight, setWeight] = useState(0);
    const [height, setHeight] = useState(0);
    const [activeDays, setActiveDays] = useState(0);
    const [sex, setSex] = useState<Sex | "">("");
    const [lastWeighIn, setLastWeighIn] = useState<BodyEntry | null>(null);

    const [oldPassword, setOldPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

    const [saving, setSaving] = useState(false);
    const [savingPw, setSavingPw] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pwError, setPwError] = useState<string | null>(null);
    const [pwSuccess, setPwSuccess] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState("");

    const [strava, setStrava] = useState<StravaStatus | null>(null);
    const [stravaImporting, setStravaImporting] = useState(false);
    const [stravaImportResult, setStravaImportResult] = useState<number | null>(null);
    const [stravaError, setStravaError] = useState<string | null>(null);
    const [exportOpen, setExportOpen] = useState(false);
    const [openReadOnly, setOpenReadOnly] = useState(readOpenReadOnly);

    const navRef = useRef<HTMLElement>(null);
    const pageRef = useRef<HTMLDivElement>(null);

    // On phones the nav is a sideways row of chips: keep the current one in view.
    useEffect(() => {
        const nav = navRef.current;
        const item = nav?.querySelector<HTMLElement>(`.profile-nav-item.active`);
        if (!nav || !item || nav.scrollWidth <= nav.clientWidth) return;
        const left = item.offsetLeft - (nav.clientWidth - item.offsetWidth) / 2;
        nav.scrollTo({ left: Math.max(0, left) });
    }, [section, loading]);

    // A new screen starts at its top, or at the card its address names (#zones).
    const firstScreen = useRef(true);
    useEffect(() => {
        if (loading) return;
        const target = location.hash && document.getElementById(location.hash.slice(1));
        if (target) { target.scrollIntoView({ block: "start" }); return; }
        if (firstScreen.current) { firstScreen.current = false; return; }
        pageRef.current?.scrollIntoView({ block: "start" });
    }, [section, location.hash, loading]);

    function fillForm(u: User) {
        setFirstName(u.firstName);
        setLastName(u.lastName);
        setUsername(u.username);
        setEmail(u.email);
        setBirthDate(u.birthDate ?? "");
        setWeight(u.weight);
        setHeight(u.height);
        setActiveDays(u.activeDays);
        setSex(u.sex ?? "");
    }

    useEffect(() => {
        Promise.all([
            getMe(),
            getStravaStatus().catch(() => null),
            getBody().catch(() => [] as BodyEntry[]),
        ]).then(([u, s, body]) => {
            setUser(u);
            fillForm(u);
            setLastWeighIn(body.at(-1) ?? null);
            if (s) setStrava(s);
            // Drop the ?strava=... the OAuth redirect leaves behind
            const stravaResult = search.get("strava");
            if (stravaResult === "missing-scope") {
                setStravaError(t("Strava wasn't connected — tick \"View data about your activities\" when approving"));
            }
            if (stravaResult) {
                window.history.replaceState({}, "", window.location.pathname);
            }
        }).finally(() => setLoading(false));
    }, [search]);

    const isDirty = user != null && (
        firstName !== user.firstName ||
        lastName !== user.lastName ||
        username !== user.username ||
        email !== user.email ||
        birthDate !== (user.birthDate ?? "") ||
        height !== user.height ||
        activeDays !== user.activeDays ||
        sex !== (user.sex ?? "")
    );

    /** Weight lives in the body log now; a weigh-in updates it here without making the form dirty. */
    function handleLogged(entry: BodyEntry) {
        setLastWeighIn(prev => (!prev || entry.date >= prev.date ? entry : prev));
        if (!lastWeighIn || entry.date >= lastWeighIn.date) {
            setWeight(entry.weightKg);
            setUser(prev => prev ? { ...prev, weight: entry.weightKg } : prev);
        }
    }

    async function handleSave() {
        if (!isDirty || saving) return;
        setSaving(true);
        setError(null);
        try {
            const sexChanged = sex !== (user?.sex ?? "");
            await updateMe({ email, username, firstName, lastName, weight, height, activeDays, birthDate });
            if (sexChanged) await updateSex(sex || null);
            setUser(prev => prev ? { ...prev, email, username, firstName, lastName, weight, height, activeDays, birthDate, sex: sex || null } : prev);
        } catch (e) {
            setError(e instanceof Error ? e.message : t("Failed to save profile"));
        } finally {
            setSaving(false);
        }
    }

    function handleDiscard() {
        if (user) fillForm(user);
        setError(null);
    }

    async function handleSavePassword(e: React.FormEvent) {
        e.preventDefault();
        if (newPassword !== confirmPassword) {
            setPwError(t("New passwords do not match"));
            return;
        }
        setSavingPw(true);
        setPwError(null);
        setPwSuccess(false);
        try {
            await changePassword(oldPassword, newPassword);
            setPwSuccess(true);
            setOldPassword("");
            setNewPassword("");
            setConfirmPassword("");
        } catch (e) {
            setPwError(e instanceof Error ? e.message : t("Failed to change password"));
        } finally {
            setSavingPw(false);
        }
    }

    async function handleDeleteAccount() {
        try {
            await deleteMe();
            logout();
        } catch (e) {
            setError(e instanceof Error ? e.message : t("Failed to delete account"));
            setShowDeleteConfirm(false);
        }
    }

    async function handleStravaConnect() {
        setStravaError(null);
        try {
            const url = await getStravaAuthUrl();
            window.location.href = url;
        } catch {
            setStravaError(t("Failed to connect to Strava"));
        }
    }

    async function handleStravaDisconnect() {
        setStravaError(null);
        try {
            await disconnectStrava();
            setStrava({ connected: false, athleteName: null, connectedAt: null, inboxMode: "Inbox", inboxMinMinutes: 20, inboxCategories: [] });
            setStravaImportResult(null);
        } catch {
            setStravaError(t("Failed to disconnect Strava"));
        }
    }

    async function handleStravaImport() {
        setStravaImporting(true);
        setStravaError(null);
        setStravaImportResult(null);
        try {
            const result = await importStravaHistory();
            setStravaImportResult(result.imported);
        } catch {
            setStravaError(t("Import failed — check your connection and try again"));
        } finally {
            setStravaImporting(false);
        }
    }

    useShortcut("s", handleSave, true);

    if (moved) {
        const [to, hash] = moved.split("#");
        return <Navigate to={{ pathname: `/profile/${to}`, search: location.search, hash: hash ? `#${hash}` : "" }} replace />;
    }

    if (loading) {
        return <ProfileSkeleton />;
    }

    const fullName = `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim();

    return (
        <div className="profile-page" ref={pageRef}>
            <PageHeader title={t("Profile")} />

            <div className="profile-body">
                <ProfileRail section={section} fullName={fullName} username={user?.username ?? ""} navRef={navRef} />

                <div className="profile-main">
                    {error && <div className="error-banner">{error}</div>}

                    {section === "account" && <AccountSection
                        firstName={firstName} lastName={lastName} username={username} email={email}
                        savingPw={savingPw} pwError={pwError} pwSuccess={pwSuccess}
                        oldPassword={oldPassword} newPassword={newPassword} confirmPassword={confirmPassword}
                        setFirstName={setFirstName} setLastName={setLastName} setUsername={setUsername} setEmail={setEmail}
                        setOldPassword={setOldPassword} setNewPassword={setNewPassword} setConfirmPassword={setConfirmPassword}
                        handleSavePassword={handleSavePassword}
                        onExport={() => setExportOpen(true)}
                        onDelete={() => { setShowDeleteConfirm(true); setDeleteConfirmText(""); }}
                    />}

                    {section === "body" && <>
                        <BodySection
                            weight={weight} height={height} birthDate={birthDate} sex={sex} activeDays={activeDays}
                            lastWeighIn={lastWeighIn}
                            setHeight={setHeight} setBirthDate={setBirthDate}
                            setSex={setSex} setActiveDays={setActiveDays}
                            handleLogged={handleLogged}
                        />
                        {cardio && <ZonesSection />}
                    </>}

                    {section === "training" && <TrainingSection
                        openReadOnly={openReadOnly} gear={user?.gear ?? []} gearIcons={user?.gearIcons ?? {}} setOpenReadOnly={setOpenReadOnly}
                    />}

                    {section === "connections" && <>
                        <HealthImportCard />
                        <AppsSection
                            strava={strava} stravaError={stravaError}
                            stravaImporting={stravaImporting} stravaImportResult={stravaImportResult}
                            handleStravaConnect={handleStravaConnect}
                            handleStravaDisconnect={handleStravaDisconnect}
                            handleStravaImport={handleStravaImport}
                        />
                        <AccessTokensSection />
                    </>}

                    {section === "preferences" && <>
                        <LanguageSection />
                        <SettingsSection group="modules" id="features" />
                        <SettingsSection group="feedback" id="feedback" />
                        <SettingsSection group="prompts" id="prompts" />
                        <SettingsSection group="loggingAids" id="logging-aids" />
                        <SettingsSection group="notifications" id="notifications" />
                        <TestEmailSection />
                        <SettingsSection group="privacy" id="privacy" />
                    </>}

                    {isDirty && (
                        <div className="profile-save-bar" role="region" aria-label={t("Unsaved changes")}>
                            <span>{t("Unsaved changes")}</span>
                            <div>
                                <Button variant="ghost" onClick={handleDiscard} disabled={saving}>{t("Discard")}</Button>
                                <Button variant="primary" icon={<Save aria-hidden />} busy={saving} onClick={handleSave}>{t("Save")}</Button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {exportOpen && <ExportOverlay onClose={() => setExportOpen(false)} />}

            <DeleteAccountDialog
                showDeleteConfirm={showDeleteConfirm}
                deleteConfirmText={deleteConfirmText}
                setShowDeleteConfirm={setShowDeleteConfirm}
                setDeleteConfirmText={setDeleteConfirmText}
                handleDeleteAccount={handleDeleteAccount}
            />
        </div>
    );
}

export default ProfilePage;
