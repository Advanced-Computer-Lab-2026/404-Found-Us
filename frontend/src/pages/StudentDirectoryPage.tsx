import { useCallback, useEffect, useRef, useState } from "react";

import {
    Alert,
    Box,
    Flex,
    Loader,
    Paper,
    Stack,
    Text,
    TextInput,
    Select,
    Group,
    Button,
    Badge,
} from "@mantine/core";
import { IconAlertCircle, IconChevronRight, IconSearch } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import {
    getStudents,
    getAdvisorOptions,
    type StudentDirectoryEntry,
    type StudentFilters,
} from "../api/students.ts";
import {
    useNavigate, // <--- Add this
} from "react-router";
/* -------------------------------------------------------------------------- */
/* Table Layout                                                               */
/* -------------------------------------------------------------------------- */
const studentTableColumns =
    "minmax(200px, 2fr) 90px 90px 80px 70px minmax(110px, 1fr) minmax(150px, 1.2fr) 110px 24px";
function StudentsTableHeader() {
    return (
        <Box
            px="lg"
            py={14}
            bg="gray.0"
            style={{
                borderBottom: "1px solid var(--mantine-color-gray-2)",
                display: "grid",
                gridTemplateColumns: studentTableColumns,
                alignItems: "center",
                columnGap: 12,
            }}
        >
            <HeaderCell label="Student" />
            <HeaderCell label="ID" />
            <HeaderCell label="Type" />
            <HeaderCell label="Major" />
            <HeaderCell label="Sem" />
            <HeaderCell label="Advisor" />
            <HeaderCell label="Workflow Status" />
            <HeaderCell label="Last Update" />
        </Box>
    );
}

function HeaderCell({ label }: { label: string }) {
    return (
        <Box>
            <Text fz={11} fw={500} c="dimmed" tt="uppercase" lts={0.6}>
                {label}
            </Text>
        </Box>
    );
}

function StudentRow({
    student,
    last,
    navigate,
}: {
    student: StudentDirectoryEntry;
    last: boolean;
    navigate: ReturnType<typeof useNavigate>;
}) {
    const initials = student.fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");

    return (
        <Box
            className="student-directory-row"
            role="link"
            tabIndex={0}
            aria-label={`Open ${student.fullName}'s student details`}
            onKeyDown={(event) => {
                if (event.key === "Enter") navigate(`/students/${student.studentId}`);
            }}
            px="lg"
            py={13}
            onClick={() => navigate(`/students/${student.studentId}`)} // <--- Add this
            style={{
                cursor: "pointer", // <--- Add this
                borderBottom: last ? undefined : "1px solid var(--mantine-color-gray-2)",
                display: "grid",
                gridTemplateColumns: studentTableColumns,
                alignItems: "center",
                columnGap: 12,
            }}
        >
            {/* Student Name & Email */}
            <Flex align="center" gap={12} style={{ minWidth: 0 }}>
                <Flex
                    w={42}
                    h={42}
                    align="center"
                    justify="center"
                    style={{
                        borderRadius: "50%",
                        background: "var(--mantine-color-brand-0)",
                        flexShrink: 0,
                    }}
                >
                    <Text fw={500} fz={14} c="brand">
                        {initials}
                    </Text>
                </Flex>
                <Box miw={0} style={{ overflow: "hidden" }}>
                    <Text fw={600} fz={14} truncate>
                        {student.fullName}
                    </Text>
                    <Text fz={12} c="dimmed" mt={2} truncate>
                        {student.email}
                    </Text>
                </Box>
            </Flex>

            {/* ID */}
            <Text fz={13} fw={500}>
                {student.studentId}
            </Text>

            {/* Type */}
            <Text fz={13} c="dimmed">
                {student.studentType}
            </Text>

            {/* Major */}
            <Text fz={13} c="dimmed">
                {student.major}
            </Text>

            {/* Semester */}
            <Text fz={13} c="dimmed">
                Sem {student.currentSemester}
            </Text>

            {/* Advisor */}
            <Text fz={13} c="dimmed" truncate>
                {student.assignedAdvisor?.fullName ?? "-"}
            </Text>

            {/* Workflow Status */}
            <Box style={{ minWidth: 0 }}>
                <Text fz={13} fw={500} truncate>
                    {student.workflowStatus}
                </Text>
                <Text fz={11} c="dimmed" truncate>
                    {student.blockingStep ?? "-"}
                </Text>
            </Box>

            {/* Last Updated */}
            <Text fz={13} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {student.lastUpdated
                    ? new Date(student.lastUpdated).toLocaleString([], {
                          dateStyle: "short",
                          timeStyle: "short",
                      })
                    : "-"}
            </Text>

            <Flex justify="flex-end" pr={12}>
                <IconChevronRight size={18} color="var(--mantine-color-dark-5)" />
            </Flex>
        </Box>
    );
}
export function StudentDirectoryPage() {
    const navigate = useNavigate();
    const [students, setStudents] = useState<StudentDirectoryEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const requestVersion = useRef(0);
    const [filters, setFilters] = useState<StudentFilters>({
        studentType: "",
        assignedAdvisor: "",
        major: "",
        currentSemester: "",
        academicStanding: "",
        workflowStatus: "",
        blockingStep: "",
        accountStatus: undefined,
    });

    const loadStudents = useCallback(
        async (searchTerm?: string, currentFilters: StudentFilters = {}) => {
            const version = ++requestVersion.current;
            try {
                setLoading(true);
                setError(null);
                const data = await getStudents(searchTerm, currentFilters);
                if (version === requestVersion.current) setStudents(data);
            } catch (err) {
                if (version === requestVersion.current)
                    setError(
                        err instanceof Error ? err.message : "Failed to load student directory.",
                    );
            } finally {
                if (version === requestVersion.current) setLoading(false);
            }
        },
        [],
    );

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            void loadStudents(search, filters);
        }, 250);

        return () => {
            window.clearTimeout(timeout);
            requestVersion.current++;
        };
    }, [loadStudents, search, filters]);
    const [advisorOptions, setAdvisorOptions] = useState<{ id: string; fullName: string }[]>([]);

    useEffect(() => {
        async function fetchAdvisors() {
            try {
                const options = await getAdvisorOptions();
                setAdvisorOptions(
                    options.map((a: any) => ({ id: a._id || a.id, fullName: a.fullName })),
                );
            } catch (err) {
                console.error("Failed to load advisors", err);
            }
        }
        fetchAdvisors();
    }, []);

    return (
        <Stack gap={24}>
            <AppHeader
                title="Student Directory"
                subtitle="View all GUC students and their current scheduling workflow
  status"
            />

            <Paper
                bg="white"
                radius={24}
                p="lg"
                withBorder
                style={{ borderColor: "var(--mantine-color-gray-1)" }}
            >
                <Stack gap={16} mb={16}>
                    <Group justify="space-between">
                        <Group gap={8}>
                            <Text fw={700}>Students</Text>
                            <Badge variant="light">
                                {loading ? "Loading" : students.length} results
                            </Badge>
                        </Group>
                        <Button
                            variant="subtle"
                            size="sm"
                            disabled={!search && !Object.values(filters).some(Boolean)}
                            onClick={() => {
                                setSearch("");
                                setFilters({});
                            }}
                        >
                            Reset filters
                        </Button>
                    </Group>
                    <TextInput
                        aria-label="Search student directory"
                        placeholder="Search by student ID, name or GUC email"
                        leftSection={<IconSearch size={18} />}
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}

                        radius="md"
                        styles={{ input: { height: 45 } }}
                    />

                    <Flex gap={12} wrap="wrap">
                        <Select
                            label="Advisor"
                            placeholder="All Advisors"
                            data={advisorOptions.map((a) => ({ value: a.id, label: a.fullName }))}
                            value={filters.assignedAdvisor}
                            onChange={(val) =>
                                setFilters((f) => ({ ...f, assignedAdvisor: val || "" }))
                            }
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                        <Select
                            label="Student Type"
                            placeholder="All Types"
                            data={["Normal", "Advising"]}
                            value={filters.studentType}
                            onChange={(val) =>
                                setFilters((f) => ({ ...f, studentType: val || "" }))
                            }
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                        <Select
                            label="Major"
                            placeholder="All Majors"
                            data={["CS", "DMET"]}
                            value={filters.major}
                            onChange={(val) => setFilters((f) => ({ ...f, major: val || "" }))}
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                        <Select
                            label="Semester"
                            placeholder="All Semesters"
                            data={Array.from({ length: 10 }, (_, i) => String(i + 1))}
                            value={filters.currentSemester}
                            onChange={(val) =>
                                setFilters((f) => ({ ...f, currentSemester: val || "" }))
                            }
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />

                        <Select
                            label="Standing"
                            placeholder="All Standings"
                            data={["Good Academic Standing", "Probation"]}
                            value={filters.academicStanding}
                            onChange={(val) =>
                                setFilters((f) => ({ ...f, academicStanding: val || "" }))
                            }
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />

                        <Select
                            label="Workflow Status"
                            placeholder="All Statuses"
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
                            value={filters.workflowStatus}
                            onChange={(val) =>
                                setFilters((f) => ({ ...f, workflowStatus: val || "" }))
                            }
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                        <Select
                            label="Account Status"
                            placeholder="All Statuses"
                            data={[
                                { value: "active", label: "Active" },
                                { value: "inactive", label: "Inactive" },
                            ]}
                            value={filters.accountStatus}
                            onChange={(val) =>
                                setFilters((f) => ({ ...f, accountStatus: val || undefined }))
                            }
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                        <Select
                            label="Blocking Step"
                            placeholder="All Blocking Steps"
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
                            onChange={(val) =>
                                setFilters((f) => ({ ...f, blockingStep: val || "" }))
                            }
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                    </Flex>
                </Stack>

                <Box
                    style={{
                        border: "1px solid var(--mantine-color-gray-2)",
                        borderRadius: 18,
                        overflow: "hidden",
                    }}
                >
                    {loading && (
                        <Box ta="center" py={50}>
                            <Loader color="brand" />
                        </Box>
                    )}

                    {error && !loading && (
                        <Box p="lg">
                            <Alert icon={<IconAlertCircle size={18} />} color="red" title="Error">
                                {error}
                            </Alert>
                        </Box>
                    )}

                    {!loading && !error && students.length === 0 && (
                        <Box ta="center" py={50}>
                            <Text c="dimmed">No students found in the directory.</Text>
                        </Box>
                    )}

                    {!loading && !error && students.length > 0 && (
                        <Box className="student-directory-scroll">
                            <StudentsTableHeader />
                            <Stack gap={0}>
                                {students.map((student, index) => (
                                    <StudentRow
                                        key={student.id}
                                        student={student}
                                        last={index === students.length - 1}
                                        navigate={navigate} // <--- Add this line
                                    />
                                ))}
                            </Stack>
                        </Box>
                    )}
                </Box>
            </Paper>
        </Stack>
    );
}
