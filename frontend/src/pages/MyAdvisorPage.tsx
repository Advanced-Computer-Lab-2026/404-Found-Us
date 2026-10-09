import { Alert, Stack } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { MyAdvisorCard } from "../components/MyAdvisorCard.tsx";
import { useAuth } from "../context/AuthContext.tsx";

export function MyAdvisorPage() {
    const { user } = useAuth();

    if (user?.role !== "Advising Student") {
        return (
            <Alert color="red" icon={<IconAlertCircle size={18} />}>
                Only advising students have an assigned advisor.
            </Alert>
        );
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="My advisor"
                subtitle="Your assigned advisor's name and GUC email"
            />
            <MyAdvisorCard />
        </Stack>
    );
}