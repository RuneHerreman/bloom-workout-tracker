import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { AccessTokenData, AccessTokenScope, CreateAccessTokenBody, CreateAccessTokenResponse } from "./types.ts";
import { locale } from "../../i18n/index.ts";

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
    { value: "ingest:write", label: "Send health data", hint: "push steps, sleep and heart data through the ingest API" },
    { value: "read", label: "Read", hint: "see your workouts, body log and profile" },
    { value: "write", label: "Write", hint: "log, change and delete workouts and other data" },
];

export const EXPIRY_OPTIONS: { days: number | null; label: string }[] = [
    { days: 30, label: "30 days" },
    { days: 90, label: "90 days" },
    { days: 365, label: "1 year" },
    { days: null, label: "Never" },
];

const scopeLabel = (s: AccessTokenScope) => SCOPES.find(x => x.value === s)?.label ?? s;

function shortDate(iso: string, now: Date): string {
    const d = new Date(iso);
    return d.toLocaleDateString(locale(), { day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

/** "Read, Write · created 4 Dec · last used 5 Dec · expires 3 Mar" */
export function describeToken(t: AccessTokenData, now = new Date()): string {
    const parts = [
        t.scopes.map(scopeLabel).join(", "),
        `created ${shortDate(t.createdAt, now)}`,
        t.lastUsedAt ? `last used ${shortDate(t.lastUsedAt, now)}` : "never used",
        t.expired ? "expired" : t.expiresAt ? `expires ${shortDate(t.expiresAt, now)}` : "no expiry",
    ];
    return parts.join(" · ");
}
