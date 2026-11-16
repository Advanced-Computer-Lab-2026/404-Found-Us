import type { ReactNode } from "react";
import { Box, Text } from "@mantine/core";

export function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <Box className="auth-shell" mih="100dvh">
            <aside className="auth-intro">
                <div className="auth-wordmark">
                    <span className="auth-mark" aria-hidden="true">404</span>
                    <span><strong>Found Us</strong><small>University system</small></span>
                </div>
                <div className="auth-intro-copy">
                    <Text component="h1">Academic schedules and advising in one system.</Text>
                    <Text>Students and university staff use the same role-aware workspace to manage academic progress and university operations.</Text>
                </div>
                <div className="auth-index" aria-label="Supported work areas">
                    <span>Schedules</span><span>Advising</span><span>Academic records</span><span>Graduation</span>
                </div>
                <Text className="auth-institution">German University in Cairo<br /><small>Media Engineering and Technology</small></Text>
            </aside>
            <main className="auth-content">
                {children}
                <Text className="auth-copyright">© {new Date().getFullYear()} German University in Cairo</Text>
            </main>
        </Box>
    );
}
