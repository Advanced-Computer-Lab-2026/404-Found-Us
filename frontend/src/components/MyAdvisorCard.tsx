import { useEffect, useState } from "react";
import { Alert, Anchor, Flex, Paper, Text, ThemeIcon } from "@mantine/core";
import { IconAlertCircle, IconUserCheck } from "@tabler/icons-react";
import { getMyAdvisor, type AdvisorSummary } from "../api/advisorManagement.ts";
import { LoadingState } from "./ui/PageStates.tsx";

export function MyAdvisorCard() {
    // undefined = still loading, null = no advisor assigned yet
    const [advisor, setAdvisor] = useState<AdvisorSummary | null | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                const data = await getMyAdvisor();
                if (!cancelled) {
                    setAdvisor(data.assignedAdvisor);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load your advisor.");
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <Paper
            bg="white"
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Text fw={600} fz="md" mb={14}>
                My advisor
            </Text>

            {error && (
                <Alert color="red" icon={<IconAlertCircle size={18} />}>
                    {error}
                </Alert>
            )}

            {!error && advisor === undefined && <LoadingState variant="list" rows={3} />}

            {!error && advisor === null && (
                <Text c="dimmed" fz="sm">
                    No advisor has been assigned to you yet.
                </Text>
            )}

            {!error && advisor && (
                <Flex align="center" gap={14}>
                    <ThemeIcon size={46} radius="xl" variant="light" color="brand">
                        <IconUserCheck size={22} />
                    </ThemeIcon>

                    <div>
                        <Text fw={600} fz="md">
                            {advisor.fullName}
                        </Text>
                        <Anchor href={`mailto:${advisor.email}`} fz="sm">
                            {advisor.email}
                        </Anchor>
                    </div>
                </Flex>
            )}
        </Paper>
    );
}
