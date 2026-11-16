import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useLocation, useNavigate } from "react-router";

import {
    Avatar,
    Badge,
    Box,
    Button,
    Group,
    Pagination,
    Select,
    SimpleGrid,
    Table,
    Tabs,
    Text,
    TextInput,
} from "@mantine/core";

import {
    IconAlertCircle,
    IconChevronRight,
    IconCircleCheck,
    IconSearch,
    IconUsers,
} from "@tabler/icons-react";

import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    PageStack,
    Panel,
    StatStrip,
    TableFrame,
} from "../components/ui";

import { useAuth } from "../context/AuthContext.tsx";

import {
    getAdvisingStudent,
    getAdvisingStudents,
    getAdvisors,
    type Advisor,
    type AdvisingStudent,
    type AdvisingStudentDetails,
} from "../api/advisors.ts";
import { statusColor } from "../components/ui/status.ts";

interface StudentRowData extends AdvisingStudent {
    major?: AdvisingStudentDetails["major"];
    currentSemester?: AdvisingStudentDetails["currentSemester"];
    advisingReasons?: AdvisingStudentDetails["advisingReasons"];
}

// Which students the list shows: only those assigned to me, or everyone.
type StudentScope = "mine" | "all";

// The list endpoint sends the populated advisor as { _id, ... } rather than
// the { id, ... } its type declares, so accept either.
function advisorIdOf(student: StudentRowData): string | undefined {
    const advisor = student.assignedAdvisor as
        (StudentRowData["assignedAdvisor"] & { _id?: string }) | null;
    return advisor?.id ?? advisor?._id;
}

/*
 * Rows and the header have fixed heights, so the number of rows that fit
 * on screen can be worked out before they render and never jumps around.
 */
const HEADER_HEIGHT = 40;
const ROW_HEIGHT = 68;
// Room kept under the table for the pager, the panel padding and the page margin.
const FOOTER_RESERVE = 112;
const MIN_ROWS = 3;

/*
 * TODO: replace with the real pending-request types once the backend
 * defines them. These values are sent as ?pendingRequestType=...
 */
const PENDING_REQUEST_TYPES = [
    { value: "None", label: "None" },
    { value: "Slot Change", label: "Slot Change" },
    { value: "Mandatory Course Removal", label: "Mandatory-Course Removal" },
    { value: "Extra Hours", label: "Extra Hours" },
    { value: "Graduation Plan Approval", label: "Graduation Plan Approval" },
    { value: "Exit Exam", label: "Exit Exam" },
];

export function AdvisingStudentsPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const myId = user?.id;

    const [students, setStudents] = useState<StudentRowData[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [search, setSearch] = useState("");
    const [advisor, setAdvisor] = useState<string | null>(null);
    const [major, setMajor] = useState<string | null>(null);
    const [advisingReason, setAdvisingReason] = useState<string | null>(null);
    const [scheduleStatus, setScheduleStatus] = useState<string | null>(null);

    const [pendingRequestType, setPendingRequestType] = useState<string | null>(null);

    // Every advisor from the backend, so the Advisor dropdown stays stable
    // even after the list is filtered down.
    const [advisors, setAdvisors] = useState<Advisor[]>([]);

    // New: quick-filter pills + pagination (client side)
    const [scope, setScope] = useState<StudentScope>("mine");

    // How many rows fit between the top of the table and the bottom of the
    // window, so the whole page (pager included) is visible without scrolling.
    const tableRef = useRef<HTMLDivElement>(null);
    const [fitRows, setFitRows] = useState(8);

    useLayoutEffect(() => {
        function measure() {
            const table = tableRef.current;
            if (!table) return;
            const tableTop = table.getBoundingClientRect().top + window.scrollY;
            const available = window.innerHeight - tableTop - HEADER_HEIGHT - FOOTER_RESERVE;
            setFitRows(Math.max(MIN_ROWS, Math.floor(available / ROW_HEIGHT)));
        }

        measure();
        // The filters above the table can change height (wrapping, the
        // "Clear filters" button), which moves the table down.
        const observer = new ResizeObserver(measure);
        observer.observe(document.body);
        window.addEventListener("resize", measure);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, []);

    // Page resets to 1 automatically whenever any filter changes: the
    // stored page only counts while the filters are the same as when it
    // was chosen.
    const filterKey = JSON.stringify([
        search,
        advisor,
        major,
        advisingReason,
        scheduleStatus,
        pendingRequestType,
        scope,
    ]);
    const [pageState, setPageState] = useState({ key: "", page: 1 });
    const page = pageState.key === filterKey ? pageState.page : 1;

    useEffect(() => {
        async function loadAdvisors() {
            try {
                const data = await getAdvisors();
                setAdvisors(data);
            } catch {
                setAdvisors([]);
            }
        }

        void loadAdvisors();
    }, []);

    const loadStudents = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);

            const data = await getAdvisingStudents({
                search: search.trim() || undefined,
                advisor: advisor || undefined,
                major: major === "CS" || major === "DMET" ? major : undefined,
                advisingReason: advisingReason || undefined,
                scheduleStatus: scheduleStatus || undefined,
                pendingRequestType: pendingRequestType || undefined,
            });

            const enrichedStudents = await Promise.all(
                data.map(async (student): Promise<StudentRowData> => {
                    try {
                        const details = await getAdvisingStudent(student.studentId);

                        return {
                            ...student,
                            major: details.major,
                            currentSemester: details.currentSemester,
                            advisingReasons: details.advisingReasons,
                        };
                    } catch {
                        return student;
                    }
                }),
            );

            setStudents(enrichedStudents);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load advising students.");
        } finally {
            setLoading(false);
        }
    }, [search, advisor, major, advisingReason, scheduleStatus, pendingRequestType]);

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            void loadStudents();
        }, 250);

        return () => window.clearTimeout(timeout);
    }, [loadStudents]);

    const advisorOptions = useMemo(() => {
        return advisors.map((advisor) => ({
            value: advisor.id,
            label: advisor.id === myId ? `Me (${advisor.fullName})` : advisor.fullName,
        }));
    }, [advisors, myId]);

    /* My students / all students + pagination */
    const myStudents = useMemo(
        () => (myId ? students.filter((student) => advisorIdOf(student) === myId) : []),
        [students, myId],
    );
    const quickFilteredStudents = scope === "mine" ? myStudents : students;

    // Always as many rows as fit on screen; the rest go to the next pages.
    const perPage = Math.min(fitRows, 10);
    const totalRows = quickFilteredStudents.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / perPage));
    const currentPage = Math.min(page, totalPages);

    const pageStudents = useMemo(
        () => quickFilteredStudents.slice((currentPage - 1) * perPage, currentPage * perPage),
        [quickFilteredStudents, currentPage, perPage],
    );

    const showingFrom = totalRows === 0 ? 0 : (currentPage - 1) * perPage + 1;
    const showingTo = Math.min(currentPage * perPage, totalRows);

    function clearFilters() {
        setSearch("");
        setAdvisor(null);
        setMajor(null);
        setAdvisingReason(null);
        setScheduleStatus(null);
        setPendingRequestType(null);
        setScope("mine");
    }

    const hasFilters =
        search.trim() !== "" ||
        advisor !== null ||
        major !== null ||
        advisingReason !== null ||
        scheduleStatus !== null ||
        pendingRequestType !== null ||
        scope !== "mine";

    const blockedCount = students.filter((student) => student.blockingStep).length;

    return (
        <PageStack>
            <StatStrip
                items={[
                    { label: "My students", value: myStudents.length, tone: "brand" },
                    { label: "All students", value: students.length, tone: "gray" },
                    {
                        label: "With a blocking step",
                        value: blockedCount,
                        tone: blockedCount > 0 ? "red" : "gray",
                    },
                ]}
            />

            <FilterPanel
                description="Narrow the list by student, advisor, major or workflow state."
                active={hasFilters}
                onClear={clearFilters}
            >
                <TextInput
                    aria-label="Search students"
                    placeholder="Search by student ID, name or email"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />

                <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }} spacing={12}>
                    <FilterSelect
                        label="Advisor"
                        placeholder="All advisors"
                        data={advisorOptions}
                        value={advisor}
                        onChange={setAdvisor}
                        searchable
                    />

                    <FilterSelect
                        label="Major"
                        placeholder="All majors"
                        data={[
                            { value: "CS", label: "Computer Science" },
                            { value: "DMET", label: "Digital Media Engineering" },
                        ]}
                        value={major}
                        onChange={setMajor}
                    />

                    <FilterSelect
                        label="Advising reason"
                        placeholder="All reasons"
                        data={[
                            { value: "Probation", label: "Probation" },
                            { value: "Unattended courses", label: "Unattended courses" },
                            { value: "Failed courses", label: "Failed courses" },
                            { value: "Transfer", label: "Transfer" },
                        ]}
                        value={advisingReason}
                        onChange={setAdvisingReason}
                    />

                    <FilterSelect
                        label="Schedule status"
                        placeholder="All statuses"
                        data={[
                            { value: "Draft", label: "Draft" },
                            {
                                value: "Ready for Student Review",
                                label: "Ready for Student Review",
                            },
                            { value: "Processed", label: "Processed" },
                        ]}
                        value={scheduleStatus}
                        onChange={setScheduleStatus}
                    />

                    <FilterSelect
                        label="Pending request"
                        placeholder="All types"
                        data={PENDING_REQUEST_TYPES}
                        value={pendingRequestType}
                        onChange={setPendingRequestType}
                    />
                </SimpleGrid>
            </FilterPanel>

            <Panel
                flush
                title="Advising students"
                description={`Showing ${showingFrom}\u2013${showingTo} of ${totalRows}`}
            >
                <Tabs
                    value={scope}
                    onChange={(value) => setScope(value === "all" ? "all" : "mine")}
                    color="brand"
                >
                    <Tabs.List px={20} style={{ borderBottom: 0 }}>
                        <Tabs.Tab value="mine">My students</Tabs.Tab>
                        <Tabs.Tab value="all">All students</Tabs.Tab>
                    </Tabs.List>
                </Tabs>

                <Box ref={tableRef}>
                    {loading && <LoadingState label="Loading students…" />}

                    {error && !loading && (
                        <Box px={20} pb={16}>
                            <ErrorState
                                message={`Unable to load students. ${error}`}
                                onRetry={() => void loadStudents()}
                            />
                        </Box>
                    )}

                    {!loading && !error && pageStudents.length === 0 && (
                        <EmptyState
                            icon={IconUsers}
                            title="No advising students match"
                            description={
                                hasFilters
                                    ? "Try a different search or clear the filters."
                                    : "There are no advising students to show yet."
                            }
                            action={
                                hasFilters ? (
                                    <Button variant="default" onClick={clearFilters}>
                                        Clear filters
                                    </Button>
                                ) : undefined
                            }
                        />
                    )}

                    {!loading && !error && pageStudents.length > 0 && (
                        <TableFrame>
                            <Table highlightOnHover style={{ minWidth: 1040 }}>
                                <Table.Thead>
                                    <Table.Tr style={{ height: HEADER_HEIGHT }}>
                                        <Table.Th pl={20}>Student</Table.Th>
                                        <Table.Th>ID</Table.Th>
                                        <Table.Th>Major · Sem</Table.Th>
                                        <Table.Th>Advising reason</Table.Th>
                                        <Table.Th>Advisor</Table.Th>
                                        <Table.Th>Workflow status</Table.Th>
                                        <Table.Th>Updated</Table.Th>
                                        <Table.Th w={40} />
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {pageStudents.map((student) => (
                                        <StudentRow
                                            key={student.studentId}
                                            student={student}
                                            onOpen={() =>
                                                navigate(
                                                    `/advising-students/${encodeURIComponent(
                                                        student.studentId,
                                                    )}`,
                                                    {
                                                        state: {
                                                            returnTo: `${location.pathname}${location.search}`,
                                                        },
                                                    },
                                                )
                                            }
                                        />
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </TableFrame>
                    )}
                </Box>

                <Group justify="flex-end" px={20} py={12} gap={12} wrap="wrap">
                    <Pagination
                        value={currentPage}
                        onChange={(value) => setPageState({ key: filterKey, page: value })}
                        total={totalPages}
                        siblings={1}
                        boundaries={1}
                        radius="md"
                        color="brand"
                    />
                </Group>
            </Panel>
        </PageStack>
    );
}

/* -------------------------------------------------------------------------- */
/* Filter select                                                              */
/* -------------------------------------------------------------------------- */

function FilterSelect({
    label,
    placeholder,
    data,
    value,
    onChange,
    searchable,
}: {
    label: string;
    placeholder: string;
    data: { value: string; label: string }[];
    value: string | null;
    onChange: (value: string | null) => void;
    searchable?: boolean;
}) {
    return (
        <Select
            label={label}
            placeholder={placeholder}
            data={data}
            value={value}
            onChange={onChange}
            searchable={searchable}
            clearable
        />
    );
}

/* -------------------------------------------------------------------------- */
/* Student row                                                                */
/* -------------------------------------------------------------------------- */

function StudentRow({ student, onOpen }: { student: StudentRowData; onOpen: () => void }) {
    const initials = student.fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");

    const workflowStatus = student.workflowStatus ?? "Not Started";
    const blockingStep = student.blockingStep;
    const reasons = student.advisingReasons ?? [];

    return (
        <Table.Tr
            style={{ height: ROW_HEIGHT, cursor: "pointer" }}
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(event) => {
                if (event.key === "Enter") onOpen();
            }}
        >
            <Table.Td pl={20}>
                <Group gap={12} wrap="nowrap">
                    <Avatar color="brand" variant="light" radius="xl" size={36}>
                        {initials}
                    </Avatar>
                    <Box miw={0}>
                        <Text fz={14} fw={600} truncate maw={240}>
                            {student.fullName}
                        </Text>
                        <Text fz={13} c="dimmed" truncate maw={240}>
                            {student.email}
                        </Text>
                    </Box>
                </Group>
            </Table.Td>

            <Table.Td className="ui-nowrap">{student.studentId}</Table.Td>

            <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {student.major ?? "\u2014"} · Sem {student.currentSemester ?? "\u2014"}
            </Table.Td>

            <Table.Td>
                <Text fz={14} truncate maw={180}>
                    {reasons[0] ?? "\u2014"}
                    {reasons.length > 1 && (
                        <Text component="span" fz={13} c="dimmed">
                            {" "}
                            +{reasons.length - 1}
                        </Text>
                    )}
                </Text>
            </Table.Td>

            <Table.Td c="dimmed">
                <Text fz={14} c="dimmed" truncate maw={160}>
                    {student.assignedAdvisor?.fullName ?? "Unassigned"}
                </Text>
            </Table.Td>

            <Table.Td>
                <Badge variant="light" size="md" color={statusColor(workflowStatus)}>
                    {workflowStatus}
                </Badge>
                <Text
                    fz={12}
                    mt={4}
                    c={blockingStep ? "red" : "dimmed"}
                    title={blockingStep ? `Blocked · ${blockingStep}` : undefined}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        whiteSpace: "nowrap",
                    }}
                >
                    {blockingStep ? (
                        <>
                            <IconAlertCircle size={13} style={{ flexShrink: 0 }} />
                            Blocked · {blockingStep}
                        </>
                    ) : (
                        <>
                            <IconCircleCheck size={13} style={{ flexShrink: 0 }} />
                            No blocking issues
                        </>
                    )}
                </Text>
            </Table.Td>

            <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {formatRelativeTime(student.lastUpdated)}
            </Table.Td>

            <Table.Td>
                <IconChevronRight size={16} color="var(--app-text-muted)" />
            </Table.Td>
        </Table.Tr>
    );
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function formatRelativeTime(dateString: string): string {
    if (!dateString) {
        return "—";
    }

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
        return "—";
    }

    const diffMs = Date.now() - date.getTime();

    const diffMinutes = Math.floor(diffMs / 60000);

    if (diffMinutes < 1) {
        return "Just now";
    }

    if (diffMinutes < 60) {
        return `${diffMinutes}m ago`;
    }

    const diffHours = Math.floor(diffMinutes / 60);

    if (diffHours < 24) {
        return `${diffHours}h ago`;
    }

    const diffDays = Math.floor(diffHours / 24);

    if (diffDays === 1) {
        return "1 day ago";
    }

    if (diffDays < 7) {
        return `${diffDays} days ago`;
    }

    if (diffDays < 30) {
        const weeks = Math.floor(diffDays / 7);

        return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
    }

    return date.toLocaleDateString();
}
