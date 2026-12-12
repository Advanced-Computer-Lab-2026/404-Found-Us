import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { LoginInput } from "@404-found-us/shared";
import * as authApi from "../api/auth.ts";
import { getProfile, type Profile } from "../api/profile.ts";
import { ApiError } from "../api/client.ts";
import { INTERNSHIP_REMINDER_KEY } from "../utils/internships.ts";

interface AuthContextValue {
    user: Profile | null;
    isLoading: boolean;
    /** True after the user chose to log out, until they sign in again. */
    loggedOut: boolean;
    /** The last signed-in user, also after their session ended. */
    lastUserId: string | undefined;
    login: (input: LoginInput) => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const AUTH_SYNC_KEY = "auth-session-changed";

function notifyOtherTabs() {
    try {
        localStorage.setItem(AUTH_SYNC_KEY, String(Date.now()));
    } catch {
        // Authentication still works when storage is unavailable; only cross-tab sync is skipped.
    }
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<Profile | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loggedOut, setLoggedOut] = useState(false);
    const [lastUserId, setLastUserId] = useState<string>();

    // No caching layer (TanStack Query etc. deliberately not used) — the current
    // user is plain component state, refetched explicitly after login/logout.
    const refreshProfile = useCallback(async () => {
        try {
            const profile = await getProfile();
            setUser(profile);
            setLastUserId(profile.id);
            setLoggedOut(false);
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                setUser(null);
            } else {
                throw err;
            }
        }
    }, []);

    useEffect(() => {
        // Intentional: checking session status against the API on mount is the one
        // canonical case for setState-from-an-effect (syncing with an external
        // system — the network), not the prop/state-derivation anti-pattern the
        // set-state-in-effect rule otherwise guards against.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void refreshProfile().finally(() => setIsLoading(false));
    }, [refreshProfile]);

    useEffect(() => {
        function syncSession(event: StorageEvent) {
            if (event.key === AUTH_SYNC_KEY) {
                void refreshProfile().catch(() => setUser(null));
            }
        }

        function clearExpiredSession() {
            setUser(null);
        }

        window.addEventListener("storage", syncSession);
        window.addEventListener("auth:unauthenticated", clearExpiredSession);
        return () => {
            window.removeEventListener("storage", syncSession);
            window.removeEventListener("auth:unauthenticated", clearExpiredSession);
        };
    }, [refreshProfile]);

    const login = useCallback(
        async (input: LoginInput) => {
            await authApi.login(input);
            // The internship reminder shows once per login: it uses this up.
            sessionStorage.setItem(INTERNSHIP_REMINDER_KEY, "1");
            await refreshProfile();
            notifyOtherTabs();
        },
        [refreshProfile],
    );

    const logout = useCallback(async () => {
        await authApi.logout().catch(() => undefined);
        setLoggedOut(true);
        setUser(null);
        notifyOtherTabs();
    }, []);

    return (
        <AuthContext.Provider value={{ user, isLoading, loggedOut, lastUserId, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextValue {
    const ctx = useContext(AuthContext);
    if (!ctx) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return ctx;
}
