import { useCallback, useEffect, useState } from "react";
import { Button, Table, Text } from "@mantine/core";
import { IconUserMinus, IconUserPlus } from "@tabler/icons-react";
import { ManageAdvisorModal } from "../components/ManageAdvisorModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { getAdvisorsInSystem, type AdvisorSummary } from "../api/advisorManagement.ts";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    PageStack,
    Panel,
    TableFrame,
} from "../components/ui/index.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";

export function AdvisorsPage() {
    const { user } = useAuth();
    const [advisors, setAdvisors] = useState<AdvisorSummary[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [modal, setModal] = useState<"add" | "remove" | null>(null);
    const pagination = useListPagination(advisors ?? []);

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
        let cancelled = false;
        getAdvisorsInSystem()
            .then((data) => {
                if (!cancelled) {
                    setAdvisors(data);
                    setError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load advisors.");
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    if (user?.role !== "Coordinator") {
        return (
            <PageStack>
                <ErrorState message="Only Coordinators can manage advisors." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            <Panel
                flush
                title="Advisors in the advising system"
                description={
                    advisors
                        ? `${advisors.length} ${advisors.length === 1 ? "advisor" : "advisors"}`
                        : undefined
                }
                actions={
                    <>
                        <Button
                            variant="default"
                            leftSection={<IconUserMinus size={18} />}
                            onClick={() => setModal("remove")}
                        >
                            Remove advisor
                        </Button>
                        <Button
                            color="brand"
                            leftSection={<IconUserPlus size={18} />}
                            onClick={() => setModal("add")}
                        >
                            Add advisor
                        </Button>
                    </>
                }
            >
                {error && <ErrorState message={error} />}

                {!error && advisors === null && <LoadingState />}

                {advisors !== null && advisors.length === 0 && (
                    <EmptyState
                        title="No advisors yet"
                        description="No advisors are in the advising system yet."
                    />
                )}

                {advisors !== null && advisors.length > 0 && (
                    <>
                    <TableFrame>
                        <Table className="ui-table" verticalSpacing="sm">
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Name</Table.Th>
                                    <Table.Th>GUC email</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((advisor) => (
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
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>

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
        </PageStack>
    );
}
