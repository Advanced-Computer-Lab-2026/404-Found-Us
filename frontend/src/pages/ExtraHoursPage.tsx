import { Paper, Stack, Text } from "@mantine/core";
import { IconClockPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ExtraHoursWalletBanner } from "../components/ExtraHoursWalletBanner.tsx";
import { useAuth } from "../context/AuthContext.tsx";

export function ExtraHoursPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student";

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Extra hours"
                subtitle="Coordinator-approved extra-hours requests and how you settle them"
            />

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Extra hours are for advising students</Text>
                    <Text fz={14} c="dimmed">
                        Approved extra-hours requests are only available on advising accounts.
                    </Text>
                </Paper>
            )}

            {allowed && (
                <>
                    <ExtraHoursWalletBanner />
                    <Paper radius="xl" p={24}>
                        <Stack align="center" gap={8} py={48}>
                            <IconClockPlus size={28} color="var(--mantine-color-gray-5)" />
                            <Text fw={600}>No approved extra-hours requests yet</Text>
                            <Text fz={14} c="dimmed" ta="center">
                                Once the Coordinator approves a request, its courses, cost and
                                payment options will appear here.
                            </Text>
                        </Stack>
                    </Paper>
                </>
            )}
        </Stack>
    );
}
