import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { LoginInput } from "@404-found-us/shared";
import * as authApi from "../api/auth.ts";
import { getProfile, type Profile } from "../api/profile.ts";
import { ApiError } from "../api/client.ts";

interface AuthContextValue {
    user: Profile | null;
    isLoading: boolean;
    login: (input: LoginInput) => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<Profile | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // No caching layer (TanStack Query etc. deliberately not used) — the current
    // user is plain component state, refetched explicitly after login/logout.
    const refreshProfile = useCallback(async () => {
        try {
            const profile = await getProfile();
            setUser(profile);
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

    const login = useCallback(
        async (input: LoginInput) => {
            await authApi.login(input);
            await refreshProfile();
        },
        [refreshProfile],
    );

    const logout = useCallback(async () => {
        await authApi.logout();
        setUser(null);
    }, []);

    return (
        <AuthContext.Provider value={{ user, isLoading, login, logout }}>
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
