import { createContext, useContext, useState, useEffect, useMemo, useCallback } from "react";
import { prefetchCoreData } from "../routePrefetch.ts";
import type { ReactNode } from "react";
import { getMe, logout as logoutApi } from "../features/auth/api.ts";
import { startSourceSync } from "../features/sources/api.ts";
import { fetchFromServer, onServerContact } from "../assets/js/data/apiClient.ts";
import { createSessionKeepAlive } from "../assets/js/data/sessionKeepAlive.ts";
import { startOutboxSync } from "../features/logbook/outbox.ts";
import { foodOutbox } from "../features/food/outbox.ts";

interface AuthContextType {
    isAuthenticated: boolean;
    isLoading: boolean;
    markAuthenticated: () => void;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

/**
 * Set while this device has a session. With it the app renders at once and checks the session in the background
 * (a 401 on any request sends you to login anyway), instead of a full-screen wait for /users/me on every start.
 */
const SIGNED_IN_HINT = "bloom.signedIn";
const hint = {
    read: () => { try { return localStorage.getItem(SIGNED_IN_HINT) === "1"; } catch { return false; } },
    set: (on: boolean) => { try { if (on) localStorage.setItem(SIGNED_IN_HINT, "1"); else localStorage.removeItem(SIGNED_IN_HINT); } catch { /* private mode */ } },
};

export function AuthProvider({ children }: { children: ReactNode }) {
    const [isAuthenticated, setIsAuthenticated] = useState<boolean>(hint.read);
    const [isLoading, setIsLoading] = useState<boolean>(() => !hint.read());

    const markAuthenticated = useCallback(() => { hint.set(true); setIsAuthenticated(true); }, []);

    const logout = useCallback(async () => {
        hint.set(false);
        try {
            await logoutApi();
        } catch {
            // server unreachable — proceed anyway, cookie will expire naturally
        }
        window.location.href = "/login";
    }, []);

    useEffect(() => {
        let isMounted = true;

        // Signed in on this device before: the page's shared data starts loading alongside the check.
        if (hint.read()) prefetchCoreData();

        const verifySession = async () => {
            try {
                await getMe();
                hint.set(true);
                if (isMounted) {
                    setIsAuthenticated(true);
                }
            } catch {
                hint.set(false);
                if (isMounted) setIsAuthenticated(false);
            } finally {
                if (isMounted) setIsLoading(false);
            }
        };

        verifySession();

        return () => { isMounted = false; };
    }, []);

    // New workouts and health data from connected apps: on open and whenever the app comes back to the front.
    useEffect(() => (isAuthenticated ? startSourceSync() : undefined), [isAuthenticated]);

    // Sessions and food logged offline are sent as soon as there is a connection and a session to send them with.
    useEffect(() => (isAuthenticated ? startOutboxSync([foodOutbox]) : undefined), [isAuthenticated]);

    // Keep the sliding session alive while the user works in the UI without
    // otherwise reaching the server; an idle tab still times out.
    useEffect(() => {
        if (!isAuthenticated) return;

        const keepAlive = createSessionKeepAlive(() => fetchFromServer<unknown>("users/me", "GET"));
        const unsubscribe = onServerContact(() => keepAlive.contact());
        const onActivity = () => keepAlive.activity();
        const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
        events.forEach(e => window.addEventListener(e, onActivity, { passive: true }));

        return () => {
            unsubscribe();
            events.forEach(e => window.removeEventListener(e, onActivity));
        };
    }, [isAuthenticated]);

    const value = useMemo(
        () => ({ isAuthenticated, isLoading, markAuthenticated, logout }),
        [isAuthenticated, isLoading, markAuthenticated, logout]
    );

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextType {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within AuthProvider");
    }
    return context;
}
