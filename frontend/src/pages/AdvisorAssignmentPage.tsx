import { useEffect, useState } from "react";
import { Alert, Table, Text, TextInput } from "@mantine/core";
import { IconCheck, IconSearch } from "@tabler/icons-react";
import { AssignAdvisorModal } from "../components/AssignAdvisorModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisorsInSystem,
    getAssignments,
    type AdvisorSummary,
    type AssignmentRow,
} from "../api/advisorManagement.ts";
import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    PageStack,
    Panel,
    RowAction,
    TableFrame,
} from "../components/ui/index.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";
import { StudentProfileLink } from "../components/StudentProfileLink.tsx";

export function AdvisorAssignmentPage() {
    const { user } = useAuth();
    const [search, setSearch] = useState("");
    const [students, setStudents] = useState<AssignmentRow[] | null>(null);
    const [advisors, setAdvisors] = useState<AdvisorSummary[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [selected, setSelected] = useState<AssignmentRow | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const pagination = useListPagination(students ?? [], search);

    useEffect(() => {
        let cancelled = false;

        const timer = window.setTimeout(async () => {
            try {
                const data = await getAssignments(search.trim() || undefined);
                if (!cancelled) {
                    setStudents(data);
                    setError(null);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load students.");
                }
            }
        }, 250);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [search, reloadKey]);

    useEffect(() => {
        getAdvisorsInSystem()
            .then(setAdvisors)
            .catch(() => setAdvisors([]));
    }, []);

    if (user?.role !== "Coordinator") {
        return (
            <PageStack>
                <ErrorState message="Only Coordinators can assign advisors." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            {notice && (
                <Alert
                    color="green"
                    icon={<IconCheck size={18} />}
                    withCloseButton
                    onClose={() => setNotice(null)}
                >
                    {notice}
                </Alert>
            )}

            <FilterPanel active={search !== ""} onClear={() => setSearch("")}>
                <TextInput
                    aria-label="Search students"
                    placeholder="Search by student ID, name or email"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />
            </FilterPanel>

            <Panel
                flush
                title="Advising students"
                description={
                    students
                        ? `${students.length} ${students.length === 1 ? "student" : "students"}`
                        : undefined
                }
            >
                {error && <ErrorState message={error} />}

                {!error && students === null && <LoadingState />}

                {students !== null && students.length === 0 && (
                    <EmptyState
                        title="No advising students match"
                        description="Try a different search."
                    />
                )}

                {students !== null && students.length > 0 && (
                    <>
                    <TableFrame>
                        <Table className="ui-table" verticalSpacing="sm">
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Student</Table.Th>
                                    <Table.Th>ID</Table.Th>
                                    <Table.Th>Current advisor</Table.Th>
                                    <Table.Th />
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((student) => (
                                    <Table.Tr key={student.studentId}>
                                        <Table.Td>
                                            <StudentProfileLink studentId={student.studentId}>
                                            <Text fw={500} fz={14}>
                                                {student.fullName}
                                            </Text>
                                            <Text fz={12} c="dimmed">
                                                {student.email}
                                            </Text>
                                            </StudentProfileLink>
                                        </Table.Td>
                                        <Table.Td className="ui-nowrap">
                                            {student.studentId}
                                        </Table.Td>
                                        <Table.Td>
                                            <Text
                                                fz={14}
                                                c={student.assignedAdvisor ? undefined : "dimmed"}
                                            >
                                                {student.assignedAdvisor?.fullName ?? "Unassigned"}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td className="ui-actions-cell">
                                            <RowAction onClick={() => setSelected(student)}>
                                                {student.assignedAdvisor
                                                    ? "Change advisor"
                                                    : "Assign advisor"}
                                            </RowAction>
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

            <AssignAdvisorModal
                key={selected?.studentId ?? "none"}
                student={selected}
                advisors={advisors}
                onClose={() => setSelected(null)}
                onDone={(message) => {
                    setNotice(message);
                    setSelected(null);
                    setReloadKey((key) => key + 1);
                }}
            />
        </PageStack>
    );
}
