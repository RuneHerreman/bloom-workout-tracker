export type AccessTokenScope = "ingest:write" | "read" | "write";

/** A token as listed; the secret is never sent again after it was made. */
export interface AccessTokenData {
    id: string;
    name: string;
    scopes: AccessTokenScope[];
    createdAt: string;
    expiresAt: string | null;
    lastUsedAt: string | null;
    expired: boolean;
}

export interface CreateAccessTokenBody {
    name: string;
    scopes: AccessTokenScope[];
    /** Leave out (or null) for a token that never expires. */
    expiresInDays?: number | null;
}

export interface CreateAccessTokenResponse {
    token: AccessTokenData;
    /** The token itself, shown once. */
    secret: string;
}
