import type { Dispatch, FormEvent, RefObject, SetStateAction } from "react";
import { Eye, EyeOff, KeyRound, Trash2 } from "lucide-react";
import { SectionHeader } from "./profileSections.tsx";

interface AccountSectionProps {
    firstName: string;
    lastName: string;
    username: string;
    email: string;
    savingPw: boolean;
    pwError: string | null;
    pwSuccess: boolean;
    oldPassword: string;
    newPassword: string;
    confirmPassword: string;
    showOldPw: boolean;
    showNewPw: boolean;
    setFirstName: (v: string) => void;
    setLastName: (v: string) => void;
    setUsername: (v: string) => void;
    setEmail: (v: string) => void;
    setOldPassword: (v: string) => void;
    setNewPassword: (v: string) => void;
    setConfirmPassword: (v: string) => void;
    handleSavePassword: (e: FormEvent) => void;
    setShowDeleteConfirm: (v: boolean) => void;
    setDeleteConfirmText: (v: string) => void;
    setShowOldPw: Dispatch<SetStateAction<boolean>>;
    setShowNewPw: Dispatch<SetStateAction<boolean>>;
    ref?: RefObject<HTMLDivElement | null>;
}

function AccountSection({
    firstName, lastName, username, email,
    savingPw, pwError, pwSuccess,
    oldPassword, newPassword, confirmPassword,
    showOldPw, showNewPw, setShowDeleteConfirm, setDeleteConfirmText,
    setFirstName, setLastName, setUsername, setEmail,
    setOldPassword, setNewPassword, setConfirmPassword,
    setShowOldPw, setShowNewPw, ref,
    handleSavePassword,
}: AccountSectionProps) {
    return (
        <>
            <SectionHeader id="account" icon={null as never} ref={ref}>
                <p className="profile-section-desc">Your username is what others see on the leaderboard. Email is for signing in.</p>
            </SectionHeader>
            <div className="profile-grid">
                <div className="profile-field">
                    <label htmlFor="firstName">First name</label>
                    <input type="text" id="firstName" value={firstName} maxLength={100} onChange={e => setFirstName(e.target.value)} />
                </div>
                <div className="profile-field">
                    <label htmlFor="lastName">Last name</label>
                    <input type="text" id="lastName" value={lastName} maxLength={100} onChange={e => setLastName(e.target.value)} />
                </div>
                <div className="profile-field">
                    <label htmlFor="username">Username</label>
                    <input type="text" id="username" value={username} maxLength={128} onChange={e => setUsername(e.target.value)} />
                </div>
                <div className="profile-field">
                    <label htmlFor="email">Email</label>
                    <input type="email" id="email" value={email} onChange={e => setEmail(e.target.value)} />
                </div>
            </div>

            <SectionHeader id="password" icon={null as never}>
                <p className="profile-section-desc">At least 8 characters.</p>
            </SectionHeader>

            <form onSubmit={handleSavePassword} className="profile-fields">
                {pwError && <div className="error-banner">{pwError}</div>}
                {pwSuccess && <div className="profile-success-banner">Password changed successfully.</div>}

                <div className="profile-grid profile-grid-3">
                    <div className="profile-field">
                        <label htmlFor="oldPassword">Current password</label>
                        <div className="profile-pw-wrap">
                            <input type={showOldPw ? "text" : "password"} id="oldPassword" value={oldPassword} required autoComplete="current-password" onChange={e => setOldPassword(e.target.value)} />
                            <button type="button" className="profile-pw-toggle" aria-label={showOldPw ? "Hide password" : "Show password"} onClick={() => setShowOldPw(v => !v)}>
                                {showOldPw ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                        </div>
                    </div>
                    <div className="profile-field">
                        <label htmlFor="newPassword">New password</label>
                        <div className="profile-pw-wrap">
                            <input type={showNewPw ? "text" : "password"} id="newPassword" value={newPassword} minLength={8} required autoComplete="new-password" onChange={e => setNewPassword(e.target.value)} />
                            <button type="button" className="profile-pw-toggle" aria-label={showNewPw ? "Hide password" : "Show password"} onClick={() => setShowNewPw(v => !v)}>
                                {showNewPw ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                        </div>
                    </div>
                    <div className="profile-field">
                        <label htmlFor="confirmPassword">Confirm new password</label>
                        <div className="profile-pw-wrap">
                            <input type={showNewPw ? "text" : "password"} id="confirmPassword" value={confirmPassword} required autoComplete="new-password" onChange={e => setConfirmPassword(e.target.value)} />
                        </div>
                    </div>
                </div>

                <div className="profile-section-actions">
                    <button type="submit" className="button-component white" disabled={savingPw || !oldPassword || !newPassword || !confirmPassword}>
                        <KeyRound size={14} />
                        Change password
                    </button>
                </div>
            </form>

            <div className="profile-section profile-danger-section" id="danger">
                <div className="profile-danger-row">
                    <div className="profile-section-head">
                        <h2 className="profile-section-title profile-danger-title">Delete account</h2>
                        <p className="profile-danger-desc">Permanently delete your account and all its data. This cannot be undone.</p>
                    </div>
                    <button type="button" className="button-component red" onClick={() => { setShowDeleteConfirm(true); setDeleteConfirmText(""); }}>
                        <Trash2 size={14} />
                        Delete account
                    </button>
                </div>
            </div>
        </>
    );
}

export default AccountSection;
