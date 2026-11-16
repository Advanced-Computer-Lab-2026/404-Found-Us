import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Group, Loader, Paper, Stack, Table, Text } from "@mantine/core";
import { IconAlertCircle, IconUserMinus, IconUserPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ManageAdvisorModal } from "../components/ManageAdvisorModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { getAdvisorsInSystem, type AdvisorSummary } from "../api/advisorManagement.ts";

export function AdvisorsPage() {
    const { user } = useAuth();
    const [advisors, setAdvisors] = useState<AdvisorSummary[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [modal, setModal] = useState<"add" | "remove" | null>(null);

    const load = useCallback(async () => {
        try {
            const data = await getAdvisorsInSystem();
            setAdvisors(data);
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load advisors.");
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => void load(), 0);
        return () => window.clearTimeout(timer);
    }, [load]);

    if (user?.role !== "Coordinator") {
        return (
            <Alert color="red" icon={<IconAlertCircle size={18} />}>
                Only Coordinators can manage advisors.
            </Alert>
        );
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Advisors"
                subtitle="Add advisors to the advising system or remove them"
            />

            <Paper
                bg="var(--app-surface)"
                radius={24}
                p="lg"
                withBorder
                style={{ borderColor: "var(--mantine-color-gray-1)" }}
            >
                <Stack gap={18}>
                    <Group justify="space-between">
                        <Text fw={600} fz={16}>
                            Advisors in the advising system
                        </Text>

                        <Group gap={10}>
                            <Button
                                leftSection={<IconUserPlus size={18} />}
                                onClick={() => setModal("add")}
                            >
                                Add advisor
                            </Button>
                            <Button
                                variant="default"
                                leftSection={<IconUserMinus size={18} />}
                                onClick={() => setModal("remove")}
                            >
                                Remove advisor
                            </Button>
                        </Group>
                    </Group>

                    {error && (
                        <Alert color="red" icon={<IconAlertCircle size={18} />}>
                            {error}
                        </Alert>
                    )}

                    {!error && advisors === null && <Loader color="brand" />}

                    {advisors !== null && advisors.length === 0 && (
                        <Text c="dimmed">No advisors are in the advising system yet.</Text>
                    )}

                    {advisors !== null && advisors.length > 0 && (
                        <Table verticalSpacing="sm">
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Name</Table.Th>
                                    <Table.Th>GUC email</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {advisors.map((advisor) => (
                                    <Table.Tr key={advisor.id}>
                                        <Table.Td>
                                            <Text fw={500} fz={14}>
                                                {advisor.fullName}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fz={14} c="dimmed">
                                                {advisor.email}
                                            </Text>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    )}
                </Stack>
            </Paper>

            <ManageAdvisorModal
                mode="add"
                opened={modal === "add"}
                onClose={() => setModal(null)}
                onDone={() => void load()}
            />
            <ManageAdvisorModal
                mode="remove"
                opened={modal === "remove"}
                onClose={() => setModal(null)}
                onDone={() => void load()}
            />
        </Stack>
    );
}
