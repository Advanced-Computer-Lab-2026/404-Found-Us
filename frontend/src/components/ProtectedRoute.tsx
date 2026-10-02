import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { Center, Loader } from "@mantine/core";
import { useAuth } from "../context/AuthContext.tsx";

export function ProtectedRoute({ children }: { children: ReactNode }) {
    const { user, isLoading } = useAuth();

    if (isLoading) {
        return (
            <Center h="100vh">
                <Loader color="brand" />
            </Center>
        );
    }

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    return children;
}
