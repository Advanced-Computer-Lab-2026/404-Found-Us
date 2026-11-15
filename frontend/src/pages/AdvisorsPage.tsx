import { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Button,
    Group,
    Loader,
    Paper,
    Stack,
    Table,
    Text,
    TextInput,
    Badge,
} from "@mantine/core";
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
    const [search, setSearch] = useState("");
    const visible = advisors?.filter((advisor) =>
        `${advisor.fullName} ${advisor.email}`.toLowerCase().includes(search.toLowerCase()),
    );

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
        void load();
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
                bg="white"
                radius={24}
                p="lg"
                withBorder
                style={{ borderColor: "var(--mantine-color-gray-1)" }}
            >
                <Stack gap={18}>
                    <Group justify="space-between">
                        <Text fw={600} fz={16}>
                            Advisors in the advising system{" "}
                            <Badge variant="light" ml={8}>
                                {advisors?.length ?? 0}
                            </Badge>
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
                                disabled={!advisors?.length}
                                leftSection={<IconUserMinus size={18} />}
                                onClick={() => setModal("remove")}
                            >
                                Remove advisor
                            </Button>
                        </Group>
                    </Group>

                    <TextInput
                        aria-label="Search advisors"
                        placeholder="Search advisors by name or email"
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}
                    />
                    {error && (
                        <Alert color="red" icon={<IconAlertCircle size={18} />}>
                            {error}{" "}
                            <Button size="compact-sm" variant="subtle" onClick={() => void load()}>
                                Try again
                            </Button>
                        </Alert>
                    )}

                    {!error && advisors === null && <Loader color="brand" />}

                    {advisors !== null && advisors.length === 0 && (
                        <Text c="dimmed">No advisors are in the advising system yet.</Text>
                    )}

                    {advisors && advisors.length > 0 && visible?.length === 0 && (
                        <Text c="dimmed" ta="center" py={32}>
                            No advisors match your search.
                        </Text>
                    )}
                    {visible !== undefined && visible.length > 0 && (
                        <Table.ScrollContainer minWidth={500}>
                            <Table
                                verticalSpacing="sm"
                                className="advisor-directory-table"
                                highlightOnHover
                            >
                                <colgroup>
                                    <col style={{ width: "45%" }} />
                                    <col style={{ width: "55%" }} />
                                </colgroup>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Name</Table.Th>
                                        <Table.Th>GUC email</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {visible.map((advisor) => (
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
                        </Table.ScrollContainer>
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
