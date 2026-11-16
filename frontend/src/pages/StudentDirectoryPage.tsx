import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, type NavigateFunction } from "react-router";

import {
    Avatar,
    Badge,
    Box,
    Flex,
    Select,
    SimpleGrid,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconChevronRight, IconSearch } from "@tabler/icons-react";

import {
    PageStack,
    Panel,
    TableFrame,
    LoadingState,
    EmptyState,
    ErrorState,
    FilterPanel,
} from "../components/ui/index.tsx";
import { statusColor } from "../components/ui/status.ts";
import {
    getStudents,
    getAdvisorOptions,
    type StudentDirectoryEntry,
    type StudentFilters,
} from "../api/students.ts";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";

const EMPTY_FILTERS: StudentFilters = {
    studentType: "",
    assignedAdvisor: "",
    major: "",
    currentSemester: "",
    academicStanding: "",
    workflowStatus: "",
    blockingStep: "",
    accountStatus: undefined,
};

function StudentRow({
    student,
    navigate,
    returnTo,
}: {
    student: StudentDirectoryEntry;
    navigate: NavigateFunction;
    returnTo: string;
}) {
    const initials = student.fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");

    return (
        <Table.Tr
            style={{ cursor: "pointer" }}
            onClick={() =>
                navigate(`/students/${student.studentId}`, { state: { returnTo } })
            }
        >
            <Table.Td pl={20}>
                <Flex align="center" gap={12} style={{ minWidth: 0 }}>
                    <Avatar color="brand" variant="light" radius="xl" size={36}>
                        {initials}
                    </Avatar>
                    <Box miw={0} maw={168}>
                        <Text fw={600} fz={14} truncate>
                            {student.fullName}
                        </Text>
                        <Text fz={12} c="dimmed" truncate>
                            {student.email}
                        </Text>
                    </Box>
                </Flex>
            </Table.Td>
            <Table.Td fz={13} fw={500} className="ui-nowrap">
                {student.studentId}
            </Table.Td>
            <Table.Td fz={13} c="dimmed">
                {student.studentType}
            </Table.Td>
            <Table.Td fz={13} c="dimmed" className="ui-nowrap">
                {student.major} · Sem {student.currentSemester}
            </Table.Td>
            <Table.Td fz={13} c="dimmed">
                <Text fz={13} truncate maw={140}>
                    {student.assignedAdvisor?.fullName ?? "-"}
                </Text>
            </Table.Td>
            <Table.Td>
                <Badge variant="light" color={statusColor(student.workflowStatus)}>
                    {student.workflowStatus}
                </Badge>
                <Text fz={12} c="dimmed" mt={4} truncate maw={170}>
                    {student.blockingStep ?? "-"}
                </Text>
            </Table.Td>
            <Table.Td fz={13} c="dimmed" miw={84}>
                {student.lastUpdated
                    ? new Date(student.lastUpdated).toLocaleString([], {
                          dateStyle: "short",
                          timeStyle: "short",
                      })
                    : "-"}
            </Table.Td>
            <Table.Td pr={20}>
                <IconChevronRight size={16} color="var(--app-text-muted)" />
            </Table.Td>
        </Table.Tr>
    );
}

export function StudentDirectoryPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const [students, setStudents] = useState<StudentDirectoryEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState<StudentFilters>(EMPTY_FILTERS);
    const pagination = useListPagination(students, `${search}:${JSON.stringify(filters)}`);

    const loadStudents = useCallback(
        async (searchTerm?: string, currentFilters: StudentFilters = {}) => {
            try {
                setLoading(true);
                setError(null);
                const data = await getStudents(searchTerm, currentFilters);
                setStudents(data);
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to load student directory.");
            } finally {
                setLoading(false);
            }
        },
        [],
    );

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            void loadStudents(search, filters);
        }, 250);

        return () => window.clearTimeout(timeout);
    }, [loadStudents, search, filters]);
    const [advisorOptions, setAdvisorOptions] = useState<{ id: string; fullName: string }[]>([]);

    useEffect(() => {
        async function fetchAdvisors() {
            try {
                const options = await getAdvisorOptions();
                setAdvisorOptions(
                    options.map((a: { _id?: string; id?: string; fullName: string }) => ({
                        id: (a._id || a.id) as string,
                        fullName: a.fullName,
                    })),
                );
            } catch (err) {
                console.error("Failed to load advisors", err);
            }
        }
        fetchAdvisors();
    }, []);

    const hasFilters =
        search !== "" ||
        Object.values(filters).some((value) => value !== "" && value !== undefined);
    const clearFilters = () => {
        setSearch("");
        setFilters(EMPTY_FILTERS);
    };

    return (
        <PageStack>
            <FilterPanel active={hasFilters} onClear={clearFilters}>
                <TextInput
                    aria-label="Search students"
                    placeholder="Search by student ID, name or GUC email"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />

                <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing={12}>
                    <Select
                        label="Advisor"
                        placeholder="All advisors"
                        data={advisorOptions.map((a) => ({ value: a.id, label: a.fullName }))}
                        value={filters.assignedAdvisor || null}
                        onChange={(val) =>
                            setFilters((f) => ({ ...f, assignedAdvisor: val || "" }))
                        }
                        clearable
                    />
                    <Select
                        label="Student type"
                        placeholder="All types"
                        data={["Normal", "Advising"]}
                        value={filters.studentType || null}
                        onChange={(val) => setFilters((f) => ({ ...f, studentType: val || "" }))}
                        clearable
                    />
                    <Select
                        label="Major"
                        placeholder="All majors"
                        data={["CS", "DMET"]}
                        value={filters.major || null}
                        onChange={(val) => setFilters((f) => ({ ...f, major: val || "" }))}
                        clearable
                    />
                    <Select
                        label="Semester"
                        placeholder="All semesters"
                        data={Array.from({ length: 10 }, (_, i) => String(i + 1))}
                        value={filters.currentSemester || null}
                        onChange={(val) =>
                            setFilters((f) => ({ ...f, currentSemester: val || "" }))
                        }
                        clearable
                    />

                    <Select
                        label="Standing"
                        placeholder="All standings"
                        data={["Good Academic Standing", "Probation"]}
                        value={filters.academicStanding || null}
                        onChange={(val) =>
                            setFilters((f) => ({ ...f, academicStanding: val || "" }))
                        }
                        clearable
                    />

                    <Select
                        label="Workflow status"
                        placeholder="All statuses"
                        data={[
                            "Schedule Assigned",
                            "Swap Request Open",
                            "Swap Completed",
                            "Swap Withdrawn",
                            "Swap Expired",
                            "Not Started",
                            "Draft",
                            "Ready for Student Review",
                            "Change Request Pending",
                            "Pending Approval",
                            "Awaiting Payment Choice",
                            "Deferred to Next Installment",
                            "Ready to Process",
                            "Processed",
                            "Reopened",
                        ]}
                        value={filters.workflowStatus || null}
                        onChange={(val) => setFilters((f) => ({ ...f, workflowStatus: val || "" }))}
                        clearable
                    />
                    <Select
                        label="Account status"
                        placeholder="All statuses"
                        data={[
                            { value: "active", label: "Active" },
                            { value: "inactive", label: "Inactive" },
                        ]}
                        value={filters.accountStatus ?? null}
                        onChange={(val) =>
                            setFilters((f) => ({ ...f, accountStatus: val || undefined }))
                        }
                        clearable
                    />
                    <Select
                        label="Blocking step"
                        placeholder="All blocking steps"
                        data={[
                            "Awaiting Swap Completion",
                            "Awaiting Draft Creation",
                            "Awaiting Draft Completion",
                            "Major Declaration Required",
                            "Schedule Validation Issue",
                            "Awaiting Student Review",
                            "Awaiting Slot-Change Decision",
                            "Awaiting Coordinator Approval",
                            "Awaiting Payment Choice",
                            "Awaiting Payment Completion",
                            "Awaiting Schedule Processing",
                        ]}
                        value={filters.blockingStep || null}
                        onChange={(val) => setFilters((f) => ({ ...f, blockingStep: val || "" }))}
                        clearable
                    />
                </SimpleGrid>
            </FilterPanel>

            <Panel
                flush
                title="Students"
                description={
                    loading || error
                        ? undefined
                        : `${students.length} ${students.length === 1 ? "student" : "students"}`
                }
            >
                {loading && <LoadingState label="Loading students…" />}

                {error && !loading && <ErrorState message={error} />}

                {!loading && !error && students.length === 0 && (
                    <EmptyState
                        title="No students found"
                        description={
                            hasFilters
                                ? "Try a different search or clear the filters."
                                : "No students found in the directory."
                        }
                    />
                )}

                {!loading && !error && students.length > 0 && (
                    <>
                    <TableFrame>
                        <Table className="ui-table" verticalSpacing="sm" highlightOnHover miw={900}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Student</Table.Th>
                                    <Table.Th>ID</Table.Th>
                                    <Table.Th>Type</Table.Th>
                                    <Table.Th>Major · Sem</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Workflow Status</Table.Th>
                                    <Table.Th>Last Update</Table.Th>
                                    <Table.Th aria-label="Open" />
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((student) => (
                                    <StudentRow
                                        key={student.id}
                                        student={student}
                                        navigate={navigate}
                                        returnTo={`${location.pathname}${location.search}`}
                                    />
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>
        </PageStack>
    );
}
