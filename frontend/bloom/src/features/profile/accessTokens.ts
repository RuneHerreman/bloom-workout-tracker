import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { AccessTokenData, AccessTokenScope, CreateAccessTokenBody, CreateAccessTokenResponse } from "./types.ts";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

export type { AccessTokenData, AccessTokenScope };

export function listAccessTokens(): Promise<AccessTokenData[]> {
    return fetchFromServer<AccessTokenData[]>("users/me/access-tokens", "GET");
}

export function createAccessToken(body: CreateAccessTokenBody): Promise<CreateAccessTokenResponse> {
    return fetchFromServer<CreateAccessTokenResponse>("users/me/access-tokens", "POST", body);
}

export function revokeAccessToken(id: string): Promise<void> {
    return fetchFromServer<void>(`users/me/access-tokens/${id}`, "DELETE");
}

export const SCOPES: { value: AccessTokenScope; label: string; hint: string }[] = [
    { value: "ingest:write", label: t("Send health data"), hint: t("push steps, sleep and heart data through the ingest API") },
    { value: "read", label: t("Read"), hint: t("see your workouts, body log and profile") },
    { value: "write", label: t("Write"), hint: t("log, change and delete workouts and other data") },
];

export const EXPIRY_OPTIONS: { days: number | null; label: string }[] = [
    { days: 30, label: t("30 days") },
    { days: 90, label: t("90 days") },
    { days: 365, label: t("1 year") },
    { days: null, label: t("Never") },
];

const scopeLabel = (s: AccessTokenScope) => SCOPES.find(x => x.value === s)?.label ?? s;

function shortDate(iso: string, now: Date): string {
    const d = new Date(iso);
    return d.toLocaleDateString(locale(), { day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

/** "Read, Write · created 4 Dec · last used 5 Dec · expires 3 Mar" */
export function describeToken(entry: AccessTokenData, now = new Date()): string {
    const parts = [
        entry.scopes.map(scopeLabel).join(", "),
        t("created {value}", { value: shortDate(entry.createdAt, now) }),
        entry.lastUsedAt ? t("last used {value}", { value: shortDate(entry.lastUsedAt, now) }) : t("never used"),
        entry.expired ? "expired" : entry.expiresAt ? t("expires {value}", { value: shortDate(entry.expiresAt, now) }) : t("no expiry"),
    ];
    return parts.join(" · ");
}
