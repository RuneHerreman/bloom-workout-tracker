import type { FormEvent } from "react";
import { Download, KeyRound, Trash2, Upload } from "lucide-react";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import PasswordInput from "../../components/ui/PasswordInput.tsx";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";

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
    setFirstName: (v: string) => void;
    setLastName: (v: string) => void;
    setUsername: (v: string) => void;
    setEmail: (v: string) => void;
    setOldPassword: (v: string) => void;
    setNewPassword: (v: string) => void;
    setConfirmPassword: (v: string) => void;
    handleSavePassword: (e: FormEvent) => void;
    onExport: () => void;
    onDelete: () => void;
}

/** Who you are, your password, and your data (export, import, delete). */
function AccountSection({
    firstName, lastName, username, email, savingPw, pwError, pwSuccess, oldPassword, newPassword, confirmPassword,
    setFirstName, setLastName, setUsername, setEmail, setOldPassword, setNewPassword, setConfirmPassword,
    handleSavePassword, onExport, onDelete,
}: AccountSectionProps) {
    return (
        <>
            <Card as="section" className="profile-section" id="account">
                <CardHeader title="Account" />
                <FieldGrid>
                    <Field label="First name"><Input value={firstName} maxLength={100} autoComplete="given-name" onChange={e => setFirstName(e.target.value)} /></Field>
                    <Field label="Last name"><Input value={lastName} maxLength={100} autoComplete="family-name" onChange={e => setLastName(e.target.value)} /></Field>
                    <Field label="Username" info="Shows on the leaderboard."><Input value={username} maxLength={128} autoComplete="username" onChange={e => setUsername(e.target.value)} /></Field>
                    <Field label="Email"><Input type="email" value={email} autoComplete="email" onChange={e => setEmail(e.target.value)} /></Field>
                </FieldGrid>
            </Card>

            <Card as="section" className="profile-section" id="password">
                <CardHeader title="Password" />
                <form onSubmit={handleSavePassword} className="profile-form">
                    <FieldGrid cols={3}>
                        <Field label="Current password"><PasswordInput value={oldPassword} required autoComplete="current-password" onChange={e => setOldPassword(e.target.value)} /></Field>
                        <Field label="New password" hint="At least 8 characters"><PasswordInput value={newPassword} minLength={8} required autoComplete="new-password" onChange={e => setNewPassword(e.target.value)} /></Field>
                        <Field label="Confirm new password" error={pwError}><PasswordInput value={confirmPassword} required autoComplete="new-password" onChange={e => setConfirmPassword(e.target.value)} /></Field>
                    </FieldGrid>
                    <div className="profile-form-actions">
                        {pwSuccess && <span className="profile-ok" role="status">Password changed</span>}
                        <Button type="submit" icon={<KeyRound aria-hidden />} busy={savingPw} disabled={!oldPassword || !newPassword || !confirmPassword}>Change password</Button>
                    </div>
                </form>
            </Card>

            <Card as="section" className="profile-section" id="data">
                <CardHeader title="Your data" />
                <div className="settings-rows">
                    <SettingRow label="Export everything" hint="Workouts, food and body data as a file" control={<Button size="sm" icon={<Download aria-hidden />} onClick={onExport}>Export</Button>} />
                    <SettingRow label="Import" hint="From a CSV, Excel, Bloom backup or MacroFactor" control={<Button size="sm" icon={<Upload aria-hidden />} to="/import">Import</Button>} />
                    <SettingRow label="Delete account" hint="Deletes everything. This can't be undone." control={<Button size="sm" variant="danger" icon={<Trash2 aria-hidden />} onClick={onDelete}>Delete</Button>} />
                </div>
            </Card>
        </>
    );
}

export default AccountSection;
