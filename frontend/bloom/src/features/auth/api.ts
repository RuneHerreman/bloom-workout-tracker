import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import type { Sex, User, UpdateUserInfoBody, UpdateTechnicalPointsBody } from "../../assets/js/data/apiTypes.ts";

export type { User };

export async function login(email: string, password: string): Promise<void> {
    await fetchFromServer<void>("users/login", "POST", { email, password });
    // Whatever the previous person on this device had cached is not for this account.
    await offlineCache.clear();
}

export async function register(
    email: string,
    password: string,
    height: number,
    weight: number,
    username: string,
    firstName: string,
    lastName: string,
    activeDays: number,
    birthDate: string
): Promise<void> {
    await fetchFromServer<void>("users/register", "POST", {
        email, password, height, weight, username, firstName, lastName, activeDays, birthDate,
    });
}

export async function logout(): Promise<void> {
    try {
        await fetchFromServer<void>("users/logout", "POST");
    } finally {
        // Even when the server can't be reached: the next person on this device must not see this user's cached data.
        await offlineCache.clear();
    }
}

let _meCache: Promise<User> | null = null;

export function getMe(): Promise<User> {
    if (!_meCache) {
        _meCache = remember(offlineCache.withFallback("me", () => fetchFromServer<User>("users/me", "GET"))
            .catch(e => { _meCache = null; throw e; }));
    }
    return _meCache;
}

export function peekMe(): User | undefined {
    return peek(_meCache);
}

export async function updateMe(body: UpdateUserInfoBody): Promise<void> {
    await fetchFromServer<unknown>("users/me", "PUT", body);
    _meCache = null;
}

export async function deleteMe(): Promise<void> {
    await fetchFromServer<unknown>("users/me", "DELETE");
    _meCache = null;
}

export async function changePassword(oldPassword: string, newPassword: string): Promise<void> {
    await fetchFromServer<unknown>("users/me/change-password", "POST", { oldPassword, newPassword });
}

export async function updateTechnicalPoints(technicalPoints: string | null): Promise<void> {
    await fetchFromServer<unknown>("users/me/technical-points", "PUT", { technicalPoints } satisfies UpdateTechnicalPointsBody);
}

export async function updateGear(gear: string[]): Promise<void> {
    await fetchFromServer<unknown>("users/me/gear", "PUT", { gear });
    _meCache = null;
}

/** Picks the icon for one gear item; null goes back to the icon guessed from its name. */
export async function setGearIcon(name: string, kind: string | null): Promise<void> {
    await fetchFromServer<unknown>("users/me/gear/icon", "PUT", { name, kind });
    _meCache = null;
}

/**
 * Renames one gear item everywhere: the gear list, and every logged workout and
 * template that uses it (they refer to gear by name). Callers should drop their
 * cached logs and templates afterwards.
 */
export async function renameGear(from: string, to: string): Promise<{ workouts: number; templates: number }> {
    const result = await fetchFromServer<{ workouts: number; templates: number }>("users/me/gear/rename", "POST", { from, to });
    _meCache = null;
    return result;
}

export async function updateSex(sex: Sex | null): Promise<void> {
    await fetchFromServer<unknown>("users/me/sex", "PUT", { sex });
    _meCache = null;
}

/** Forget the cached profile, e.g. after the body log changed the current weight. */
export function invalidateMe(): void {
    _meCache = null;
}

