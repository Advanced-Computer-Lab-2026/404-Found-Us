import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { Center, Loader } from "@mantine/core";
import { useAuth } from "../context/AuthContext.tsx";
import type { SignInState } from "../utils/homePath.ts";

export function ProtectedRoute({ children }: { children: ReactNode }) {
    const { user, isLoading, loggedOut, lastUserId } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return (
            <Center h="100vh">
                <Loader color="brand" />
            </Center>
        );
    }

    if (!user) {
        // Signing in continues to this page, unless the user left it by logging out.
        const state: SignInState | undefined = loggedOut
            ? undefined
            : { from: location.pathname + location.search, userId: lastUserId };
        return <Navigate to="/login" replace state={state} />;
    }

    return children;
}
