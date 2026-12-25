import type { FormEvent } from "react";
import { Download, KeyRound, Trash2, Upload } from "../../components/icons/index.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import PasswordInput from "../../components/ui/PasswordInput.tsx";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import {t} from "../../i18n/index.ts";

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
                <CardHeader title={t("Account")} />
                <FieldGrid>
                    <Field label={t("First name")}><Input value={firstName} maxLength={100} autoComplete="given-name" onChange={e => setFirstName(e.target.value)} /></Field>
                    <Field label={t("Last name")}><Input value={lastName} maxLength={100} autoComplete="family-name" onChange={e => setLastName(e.target.value)} /></Field>
                    <Field long label={t("Username")} info={t("Shows on the leaderboard.")}><Input value={username} maxLength={128} autoComplete="username" onChange={e => setUsername(e.target.value)} /></Field>
                    <Field long label={t("Email")}><Input type="email" value={email} autoComplete="email" onChange={e => setEmail(e.target.value)} /></Field>
                </FieldGrid>
            </Card>

            <Card as="section" className="profile-section" id="password">
                <CardHeader title={t("Password")} />
                <form onSubmit={handleSavePassword} className="profile-form">
                    <FieldGrid cols={3}>
                        <Field long label={t("Current password")}><PasswordInput value={oldPassword} required autoComplete="current-password" onChange={e => setOldPassword(e.target.value)} /></Field>
                        <Field long label={t("New password")} hint={t("At least 8 characters")}><PasswordInput value={newPassword} minLength={8} required autoComplete="new-password" onChange={e => setNewPassword(e.target.value)} /></Field>
                        <Field long label={t("Confirm new password")} error={pwError}><PasswordInput value={confirmPassword} required autoComplete="new-password" onChange={e => setConfirmPassword(e.target.value)} /></Field>
                    </FieldGrid>
                    <div className="profile-form-actions">
                        {pwSuccess && <span className="profile-ok" role="status">{t("Password changed")}</span>}
                        <Button type="submit" icon={<KeyRound aria-hidden />} busy={savingPw} disabled={!oldPassword || !newPassword || !confirmPassword}>{t("Change password")}</Button>
                    </div>
                </form>
            </Card>

            <Card as="section" className="profile-section" id="data">
                <CardHeader title={t("Your data")} />
                <div className="settings-rows">
                    <SettingRow label={t("Export everything")} hint={t("Workouts, food and body data as a file")} control={<Button size="sm" icon={<Download aria-hidden />} onClick={onExport}>{t("Export")}</Button>} />
                    <SettingRow label={t("Import")} hint={t("From a CSV, Excel, Bloom backup or MacroFactor")} control={<Button size="sm" icon={<Upload aria-hidden />} to="/import">{t("Import")}</Button>} />
                    <SettingRow label={t("Delete account")} hint={t("Deletes everything. This can't be undone.")} control={<Button size="sm" variant="danger" icon={<Trash2 aria-hidden />} onClick={onDelete}>{t("Delete")}</Button>} />
                </div>
            </Card>
        </>
    );
}

export default AccountSection;
