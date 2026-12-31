import { deviceOwner } from "../../offline/owner.ts";
import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import { invalidateSwr } from "../../utils/swrCache.ts";
import { forgetLast, readLast, writeLast } from "../../utils/lastSeen.ts";

export interface User {
    id: string;
    email: string;
    /** Only an email and a password are asked at sign-up: the rest is null (or empty) until someone fills it in. */
    username: string | null;
    firstName: string;
    lastName: string;
    weight: number | null;
    height: number | null;
    /** 0: no training days picked. */
    activeDays: number;
    birthDate: string | null;
    technicalPoints: string | null;
    gear?: string[];
    /** Icons picked for gear items, by name; items without one get an icon guessed from the name. */
    gearIcons?: Record<string, string>;
    /** Km after which an item is due, by name; 0 is never, without an entry it has the usual one of its kind. */
    gearLimits?: Record<string, number>;
    /** Whether other users can see you on the monthly leaderboard. */
    showOnLeaderboard: boolean;
    /** Only used for resting-energy estimates. */
    sex?: Sex | null;
}

export type Sex = "Male" | "Female";

export interface RegisterUserBody {
    email: string;
    password: string;
}

export interface LoginUserBody {
    email: string;
    password: string;
}

export type UpdateUserInfoBody = Pick<User, "email" | "username" | "firstName" | "lastName" | "weight" | "height" | "activeDays" | "birthDate">;

export interface UpdateUserInfoResponse {
    userId: string;
}

export interface ChangeUserPasswordBody {
    oldPassword: string;
    newPassword: string;
}

export interface UpdateTechnicalPointsBody {
    technicalPoints: string | null;
}



/**
 * Signs in with `request` (a login or a new account). Whatever the previous person on this device had cached is not for
 * this account, and what they still had to send waits until it is known who signed in.
 */
async function startSession(request: () => Promise<void>): Promise<void> {
    const before = deviceOwner.current();
    deviceOwner.clear();
    try {
        await request();
    } catch (e) {
        if (before) deviceOwner.set(before);
        throw e;
    }
    forgetLast();
    _meCache = null;
    await offlineCache.clear();
    await getMe();
}

export function login(email: string, password: string): Promise<void> {
    return startSession(() => fetchFromServer<void>("users/login", "POST", { email, password }));
}

/** Whether this Bloom can mail a password reset link. */
export async function canResetByEmail(): Promise<boolean> {
    return (await fetchFromServer<{ byEmail: boolean }>("users/password-reset", "GET")).byEmail;
}

/** Asks for a reset link; succeeds whether or not the address has an account. */
export async function requestPasswordReset(email: string): Promise<void> {
    await fetchFromServer<unknown>("users/password-reset", "POST", { email });
}

export async function isResetLinkUsable(token: string): Promise<boolean> {
    return (await fetchFromServer<{ usable: boolean }>("users/password-reset/check", "POST", { token })).usable;
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
    await fetchFromServer<void>("users/password-reset/complete", "POST", { token, newPassword });
}

/** Switches both recap emails off with the link from one; works without signing in. */
export async function unsubscribeFromRecapEmails(token: string): Promise<void> {
    await fetchFromServer<void>("users/recap-emails/unsubscribe", "POST", { token });
}

/** Whether new accounts can be made on this Bloom. */
export async function canRegister(): Promise<boolean> {
    return (await fetchFromServer<{ open: boolean }>("users/register", "GET")).open;
}

/** Makes the account and signs in. */
export function register(email: string, password: string): Promise<void> {
    return startSession(() => fetchFromServer<void>("users/register", "POST", { email, password } satisfies RegisterUserBody));
}

export async function logout(): Promise<void> {
    try {
        await fetchFromServer<void>("users/logout", "POST");
    } finally {
        // Even when the server can't be reached: the next person on this device must not see this user's cached data.
        // What wasn't sent yet, and their drafts, stay for when they sign in again.
        deviceOwner.clear();
        await offlineCache.clear();
        forgetLast();
        invalidateSwr();
    }
}

let _meCache: Promise<User> | null = null;

export function getMe(): Promise<User> {
    if (!_meCache) {
        _meCache = remember(offlineCache.withFallback("me", () => fetchFromServer<User>("users/me", "GET"))
            .then(me => { deviceOwner.set(me.id); writeLast("user", { id: me.id, username: me.username, activeDays: me.activeDays } satisfies LastUser); return me; })
            .catch(e => { _meCache = null; throw e; }));
    }
    return _meCache;
}

export function peekMe(): User | undefined {
    return peek(_meCache);
}

export type LastUser = Pick<User, "id" | "username" | "activeDays">;

/** Who is signed in on this device, before the server confirmed it: opens that person's caches on the first frame. */
export function lastUser(): LastUser | undefined {
    return peekMe() ?? readLast<LastUser>("user");
}

export async function updateMe(body: UpdateUserInfoBody): Promise<void> {
    await fetchFromServer<unknown>("users/me", "PUT", body);
    _meCache = null;
}

/** Changes only these details; the rest of the profile stays as it is. */
export async function patchMe(changes: Partial<UpdateUserInfoBody>): Promise<void> {
    const { email, username, firstName, lastName, weight, height, activeDays, birthDate } = await getMe();
    await updateMe({ email, username, firstName, lastName, weight, height, activeDays, birthDate, ...changes });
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

/** Sets after how many km one gear item is due (0: never); null goes back to the usual limit of its kind. */
export async function setGearLimit(name: string, km: number | null): Promise<void> {
    await fetchFromServer<unknown>("users/me/gear/limit", "PUT", { name, km });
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

