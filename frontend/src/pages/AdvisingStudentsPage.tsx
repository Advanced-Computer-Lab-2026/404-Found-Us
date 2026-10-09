import {
    useCallback,
    useEffect,
    useMemo,
    useState,
} from "react";

import type { CSSProperties, ReactNode } from "react";

import { useNavigate } from "react-router";

import {
    Alert,
    Badge,
    Box,
    Button,
    CloseButton,
    Flex,
    Group,
    Loader,
    Pagination,
    Paper,
    Select,
    SimpleGrid,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";

import {
    IconAdjustmentsHorizontal,
    IconAlertCircle,
    IconCheck,
    IconChevronDown,
    IconChevronRight,
    IconCircleCheck,
    IconClock,
    IconHourglass,
    IconSearch,
    IconUsers,
} from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";

import { useAuth } from "../context/AuthContext.tsx";

import {
    getAdvisingStudent,
    getAdvisingStudents,
    getAdvisors,
    type Advisor,
    type AdvisingStudent,
    type AdvisingStudentDetails,
} from "../api/advisors.ts";

interface StudentRowData extends AdvisingStudent {
    major?: AdvisingStudentDetails["major"];
    currentSemester?: AdvisingStudentDetails["currentSemester"];
    advisingReasons?: AdvisingStudentDetails["advisingReasons"];
}

type QuickFilter = "all" | "needs" | "progress";

/*
 * Shared columns for BOTH the header and student rows.
 */
const studentTableColumns =
    "minmax(210px, 2fr) 100px 120px minmax(120px, 1.2fr) minmax(130px, 1.1fr) 220px 100px 24px";

const ROWS_PER_PAGE_OPTIONS = ["8", "16", "24", "50"];

/*
 * TODO: replace with the real pending-request types once the backend
 * defines them. These values are sent as ?pendingRequestType=...
 */
const PENDING_REQUEST_TYPES = [
    { value: "Slot Change", label: "Slot Change" },
    { value: "Extra Hours ", label: "Extra Hours " },
    { value: "Exit Exam", label: "Exit Exam" },
    { value: "Mandatory Course Removal", label: "Mandatory Course Removal" },
];

/* -------------------------------------------------------------------------- */
/* Status helpers (same rules as before, just shared)                         */
/* -------------------------------------------------------------------------- */

function isNeedsAction(student: StudentRowData): boolean {
    const step = (student.blockingStep ?? "").toLowerCase();

    return (
        step.includes("advisor") ||
        step.includes("schedule") ||
        step.includes("approval")
    );
}

function isInProgress(student: StudentRowData): boolean {
    const status = (student.workflowStatus ?? "").toLowerCase();

    return status === "draft" || status.includes("progress");
}

export function AdvisingStudentsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const myId = user?.id;

    const [students, setStudents] = useState<StudentRowData[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [myStudentsCount, setMyStudentsCount] = useState(0);
    const [myStudentsLoading, setMyStudentsLoading] = useState(true);

    const [search, setSearch] = useState("");
    const [advisor, setAdvisor] = useState<string | null>(null);
    const [major, setMajor] = useState<string | null>(null);
    const [advisingReason, setAdvisingReason] = useState<string | null>(
        null,
    );
    const [scheduleStatus, setScheduleStatus] = useState<string | null>(
        null,
    );

    const [pendingRequestType, setPendingRequestType] = useState<
        string | null
    >(null);

    // Every advisor from the backend, so the Advisor dropdown stays stable
    // even after the list is filtered down.
    const [advisors, setAdvisors] = useState<Advisor[]>([]);

    // New: quick-filter pills + pagination (client side)
    const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
    const [rowsPerPage, setRowsPerPage] = useState("8");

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
        quickFilter,
        rowsPerPage,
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
                major:
                    major === "CS" || major === "DMET"
                        ? major
                        : undefined,
                advisingReason: advisingReason || undefined,
                scheduleStatus: scheduleStatus || undefined,
                pendingRequestType: pendingRequestType || undefined,
            });

            const enrichedStudents = await Promise.all(
                data.map(async (student): Promise<StudentRowData> => {
                    try {
                        const details = await getAdvisingStudent(
                            student.studentId,
                        );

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
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to load advising students.",
            );
        } finally {
            setLoading(false);
        }
    }, [
        search,
        advisor,
        major,
        advisingReason,
        scheduleStatus,
        pendingRequestType,
    ]);

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            void loadStudents();
        }, 250);

        return () => window.clearTimeout(timeout);
    }, [loadStudents]);

    /*
     * My Students count is independent of the table filters.
     */
    useEffect(() => {
        if (!myId) {
            return;
        }

        const advisorId = myId;

        let cancelled = false;

        async function loadMyStudents() {
            try {
                setMyStudentsLoading(true);

                const data = await getAdvisingStudents({
                    advisor: advisorId,
                });

                if (!cancelled) {
                    setMyStudentsCount(data.length);
                }
            } catch {
                if (!cancelled) {
                    setMyStudentsCount(0);
                }
            } finally {
                if (!cancelled) {
                    setMyStudentsLoading(false);
                }
            }
        }

        void loadMyStudents();

        return () => {
            cancelled = true;
        };
    }, [myId]);

    // No logged-in advisor id => nothing to load, show 0
    const myStudentsValue = !myId
        ? 0
        : myStudentsLoading
          ? null
          : myStudentsCount;

    const needsActionCount = useMemo(
        () => students.filter(isNeedsAction).length,
        [students],
    );

    const inProgressCount = useMemo(
        () => students.filter(isInProgress).length,
        [students],
    );

    const advisorOptions = useMemo(() => {
        return advisors.map((advisor) => ({
            value: advisor.id,
            label:
                advisor.id === myId
                    ? `Me (${advisor.fullName})`
                    : advisor.fullName,
        }));
    }, [advisors, myId]);

    /* Quick filter pills + pagination */
    const quickFilteredStudents = useMemo(() => {
        switch (quickFilter) {
            case "needs":
                return students.filter(isNeedsAction);
            case "progress":
                return students.filter(isInProgress);
            default:
                return students;
        }
    }, [students, quickFilter]);

    const perPage = Number(rowsPerPage);
    const totalRows = quickFilteredStudents.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / perPage));
    const currentPage = Math.min(page, totalPages);

    const pageStudents = useMemo(
        () =>
            quickFilteredStudents.slice(
                (currentPage - 1) * perPage,
                currentPage * perPage,
            ),
        [quickFilteredStudents, currentPage, perPage],
    );

    const showingFrom =
        totalRows === 0 ? 0 : (currentPage - 1) * perPage + 1;
    const showingTo = Math.min(currentPage * perPage, totalRows);

    function clearFilters() {
        setSearch("");
        setAdvisor(null);
        setMajor(null);
        setAdvisingReason(null);
        setScheduleStatus(null);
        setPendingRequestType(null);
        setQuickFilter("all");
    }

    const hasFilters =
        search.trim() !== "" ||
        advisor !== null ||
        major !== null ||
        advisingReason !== null ||
        scheduleStatus !== null ||
        pendingRequestType !== null ||
        quickFilter !== "all";

    return (
        <Stack gap={24}>
            <AppHeader
                title="Advising Students"
                subtitle="View and manage students assigned to you and their advising workflow"
            />

            {/* Summary cards */}
            <SimpleGrid
                cols={{ base: 1, sm: 3 }}
                spacing={16}
            >
                <SummaryCard
                    icon={<IconUsers size={24} />}
                    color="blue"
                    label="My Students"
                    description="currently assigned to me"
                    value={myStudentsValue}
                />

                <SummaryCard
                    icon={<IconClock size={24} />}
                    color="orange"
                    label="Needs My Action"
                    description="awaiting my approval or review"
                    value={needsActionCount}
                />

                <SummaryCard
                    icon={<IconHourglass size={24} />}
                    color="blue"
                    label="In Progress"
                    description="students in advising workflow"
                    value={inProgressCount}
                />

            </SimpleGrid>

            {/* Filters + table + pagination, all in one card */}
            <Paper
                bg="white"
                radius={24}
                p="lg"
                withBorder
                style={{
                    borderColor: "var(--mantine-color-gray-1)",
                }}
            >
                <Stack gap={18}>
                    {/* Search + selects */}
                    <Flex gap={12} wrap="wrap" align="stretch">
                        <Box flex="1.6 1 240px">
                            <TextInput
                                placeholder="Search by student ID, name or email"
                                leftSection={
                                    <IconSearch size={18} />
                                }
                                value={search}
                                onChange={(event) =>
                                    setSearch(
                                        event.currentTarget.value,
                                    )
                                }
                                radius={14}
                                styles={{
                                    input: {
                                        height: 62,
                                        borderColor:
                                            "var(--mantine-color-gray-3)",
                                    },
                                }}
                            />
                        </Box>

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
                                {
                                    value: "CS",
                                    label: "Computer Science",
                                },
                                {
                                    value: "DMET",
                                    label: "Digital Media Engineering",
                                },
                            ]}
                            value={major}
                            onChange={setMajor}
                        />

                        <FilterSelect
                            label="Advising Reason"
                            placeholder="All reasons"
                            data={[
                                {
                                    value: "Probation",
                                    label: "Probation",
                                },
                                {
                                    value: "Unattended courses",
                                    label: "Unattended courses",
                                },
                                {
                                    value: "Failed courses",
                                    label: "Failed courses",
                                },
                                {
                                    value: "Transfer",
                                    label: "Transfer",
                                },
                            ]}
                            value={advisingReason}
                            onChange={setAdvisingReason}
                        />

                        <FilterSelect
                            label="Schedule Status"
                            placeholder="All statuses"
                            data={[
                                {
                                    value: "Not Started",
                                    label: "Not Started",
                                },
                                {
                                    value: "Draft",
                                    label: "Draft",
                                },
                                {
                                    value: "Ready for Student Review",
                                    label: "Ready for Student Review",
                                },
                                {
                                    value: "Change Request Pending",
                                    label: "Change Request Pending",
                                },
                                {
                                    value: "Pending Approval",
                                    label: "Pending Approval",
                                },
                                {
                                    value: "Awaiting Payment Choice",
                                    label: "Awaiting Payment Choice",
                                },
                                {
                                    value: "Deferred to Next Installment",
                                    label: "Deferred to Next Installment",
                                },
                                {
                                    value: "Ready to Process",
                                    label: "Ready to Process",
                                },
                                {
                                    value: "Processed",
                                    label: "Processed",
                                },
                                {
                                    value: "Reopened",
                                    label: "Reopened",
                                },
                            ]}
                            value={scheduleStatus}
                            onChange={setScheduleStatus}
                        />

                        <FilterSelect
                            label="Pending Request"
                            placeholder="All types"
                            data={PENDING_REQUEST_TYPES}
                            value={pendingRequestType}
                            onChange={setPendingRequestType}
                        />
                    </Flex>

                    {/* Quick filter pills + clear filters */}
                    <Flex
                        justify="space-between"
                        align="flex-start"
                        gap={12}
                        wrap="wrap"
                    >
                        <Group gap={10}>
                            <FilterPill
                                label={`All (${students.length})`}
                                active={quickFilter === "all"}
                                onClick={() => setQuickFilter("all")}
                            />
                            <FilterPill
                                label={`Needs My Action (${needsActionCount})`}
                                active={quickFilter === "needs"}
                                onClick={() =>
                                    setQuickFilter("needs")
                                }
                            />
                            <FilterPill
                                label={`In Progress (${inProgressCount})`}
                                active={quickFilter === "progress"}
                                onClick={() =>
                                    setQuickFilter("progress")
                                }
                            />
                        </Group>

                        <Stack gap={10} align="flex-end">
                            {hasFilters && (
                                <Button
                                    variant="default"
                                    radius="md"
                                    size="md"
                                    leftSection={
                                        <IconAdjustmentsHorizontal
                                            size={18}
                                        />
                                    }
                                    onClick={clearFilters}
                                    styles={{
                                        root: {
                                            fontWeight: 400,
                                            borderColor:
                                                "var(--mantine-color-gray-3)",
                                        },
                                    }}
                                >
                                    Clear filters
                                </Button>
                            )}

                            <Text fz={13} c="dimmed">
                                Showing {showingFrom}–{showingTo} of{" "}
                                {totalRows}
                            </Text>
                        </Stack>
                    </Flex>

                    {/* Inner table */}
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
                                <Alert
                                    icon={
                                        <IconAlertCircle
                                            size={18}
                                        />
                                    }
                                    color="red"
                                    title="Unable to load students"
                                >
                                    {error}
                                </Alert>
                            </Box>
                        )}

                        {!loading &&
                            !error &&
                            pageStudents.length === 0 && (
                                <Box ta="center" py={50}>
                                    <Text c="dimmed">
                                        No advising students match
                                        your filters.
                                    </Text>
                                </Box>
                            )}

                        {!loading &&
                            !error &&
                            pageStudents.length > 0 && (
                                <Box>
                                    <StudentsTableHeader />

                                    <Stack gap={0}>
                                        {pageStudents.map(
                                            (student, index) => (
                                                <StudentRow
                                                    key={
                                                        student.studentId
                                                    }
                                                    student={
                                                        student
                                                    }
                                                    last={
                                                        index ===
                                                        pageStudents.length -
                                                            1
                                                    }
                                                    onClick={() =>
                                                        navigate(
                                                            `/advising-students/${encodeURIComponent(
                                                                student.studentId,
                                                            )}`,
                                                        )
                                                    }
                                                />
                                            ),
                                        )}
                                    </Stack>
                                </Box>
                            )}
                    </Box>

                    {/* Footer: rows per page + pagination */}
                    <Flex
                        justify="space-between"
                        align="center"
                        gap={12}
                        wrap="wrap"
                    >
                        <Group gap={8}>
                            <Text fz={13} c="dimmed">
                                Rows per page:
                            </Text>

                            <Select
                                data={ROWS_PER_PAGE_OPTIONS}
                                value={rowsPerPage}
                                onChange={(value) =>
                                    setRowsPerPage(value ?? "8")
                                }
                                allowDeselect={false}
                                variant="unstyled"
                                size="sm"
                                w={64}
                                styles={{
                                    input: {
                                        fontWeight: 500,
                                    },
                                }}
                            />
                        </Group>

                        <Pagination
                            value={currentPage}
                            onChange={(value) =>
                                setPageState({
                                    key: filterKey,
                                    page: value,
                                })
                            }
                            total={totalPages}
                            siblings={1}
                            boundaries={1}
                            radius="md"
                            color="brand"
                            size="md"
                        />
                    </Flex>
                </Stack>
            </Paper>
        </Stack>
    );
}

/* -------------------------------------------------------------------------- */
/* Summary Card                                                               */
/* -------------------------------------------------------------------------- */

function SummaryCard({
    icon,
    color,
    label,
    description,
    value,
}: {
    icon: ReactNode;
    color: string;
    label: string;
    description: string;
    value: number | null;
}) {
    return (
        <Paper
            bg="white"
            radius={20}
            p="lg"
            withBorder
            style={{
                borderColor: "var(--mantine-color-gray-1)",
            }}
        >
            <Flex gap={16} align="flex-start">
                <Flex
                    w={52}
                    h={52}
                    align="center"
                    justify="center"
                    style={{
                        borderRadius: 14,
                        flexShrink: 0,
                        background: `var(--mantine-color-${color}-0)`,
                        color: `var(--mantine-color-${color}-6)`,
                    }}
                >
                    {icon}
                </Flex>

                <Box miw={0}>
                    <Text fz={14} c="dimmed">
                        {label}
                    </Text>

                    {value === null ? (
                        <Loader
                            size="sm"
                            mt={10}
                            color="brand"
                        />
                    ) : (
                        <Text fz={32} fw={700} lh={1.15} mt={2}>
                            {value}
                        </Text>
                    )}

                    <Text fz={13} c="dimmed" mt={4}>
                        {description}
                    </Text>
                </Box>
            </Flex>
        </Paper>
    );
}

/* -------------------------------------------------------------------------- */
/* Filter select (label on top, value below, inside one bordered box)         */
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
        <Box
            flex="1 1 160px"
            px={16}
            py={9}
            bg="white"
            style={{
                border: "1px solid var(--mantine-color-gray-3)",
                borderRadius: 14,
            }}
        >
            <Text fz={12} c="dimmed" lh={1.3}>
                {label}
            </Text>

            <Select
                variant="unstyled"
                size="sm"
                placeholder={placeholder}
                data={data}
                value={value}
                onChange={onChange}
                searchable={searchable}
                allowDeselect
                rightSection={
                    value ? (
                        <CloseButton
                            size="sm"
                            variant="transparent"
                            aria-label={`Clear ${label}`}
                            onMouseDown={(event) =>
                                event.preventDefault()
                            }
                            onClick={() => onChange(null)}
                        />
                    ) : (
                        <IconChevronDown size={16} />
                    )
                }
                rightSectionPointerEvents={value ? "all" : "none"}
                style={
                    {
                        "--input-placeholder-color":
                            "var(--mantine-color-dark-8)",
                    } as CSSProperties
                }
                styles={{
                    input: {
                        height: 26,
                        minHeight: 26,
                        fontWeight: 500,
                    },
                }}
            />
        </Box>
    );
}

/* -------------------------------------------------------------------------- */
/* Quick filter pill                                                          */
/* -------------------------------------------------------------------------- */

function FilterPill({
    label,
    active,
    onClick,
}: {
    label: string;
    active: boolean;
    onClick: () => void;
}) {
    return (
        <Button
            variant={active ? "light" : "default"}
            color="brand"
            radius="xl"
            size="sm"
            leftSection={
                active ? <IconCheck size={16} /> : undefined
            }
            onClick={onClick}
            styles={{
                root: {
                    fontWeight: 400,
                    borderColor: active
                        ? "transparent"
                        : "var(--mantine-color-gray-3)",
                },
            }}
        >
            {label}
        </Button>
    );
}

/* -------------------------------------------------------------------------- */
/* Table Header                                                               */
/* -------------------------------------------------------------------------- */

function StudentsTableHeader() {
    return (
        <Box
            px="lg"
            py={14}
            bg="gray.0"
            style={{
                borderBottom:
                    "1px solid var(--mantine-color-gray-2)",
                display: "grid",
                gridTemplateColumns: studentTableColumns,
                alignItems: "center",
                columnGap: 12,
            }}
        >
            <HeaderCell label="Student" />
            <HeaderCell label="ID" />
            <HeaderCell label="Major · Sem" />
            <HeaderCell label="Advising Reason" />
            <HeaderCell label="Advisor" />
            <HeaderCell label="Workflow Status" />
            <HeaderCell label="Updated" />
            <Box />
        </Box>
    );
}

function HeaderCell({ label }: { label: string }) {
    return (
        <Box>
            <Text
                fz={11}
                fw={500}
                c="dimmed"
                tt="uppercase"
                lts={0.6}
            >
                {label}
            </Text>
        </Box>
    );
}

/* -------------------------------------------------------------------------- */
/* Student Row                                                                */
/* -------------------------------------------------------------------------- */

function StudentRow({
    student,
    last,
    onClick,
}: {
    student: StudentRowData;
    last: boolean;
    onClick: () => void;
}) {
    const initials = student.fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");

    const workflowStatus = student.workflowStatus ?? "Not Started";
    const blockingStep = student.blockingStep ;
    const reasons = student.advisingReasons ?? [];

    return (
        <Box
            px="lg"
            py={13}
            style={{
                borderBottom: last
                    ? undefined
                    : "1px solid var(--mantine-color-gray-2)",
                cursor: "pointer",
                display: "grid",
                gridTemplateColumns: studentTableColumns,
                alignItems: "center",
                columnGap: 12,
            }}
            onClick={onClick}
        >
            {/* Student */}
            <Flex
                align="center"
                gap={12}
                style={{ minWidth: 0 }}
            >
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

            {/* Student ID */}
            <Text fz={13} fw={500}>
                {student.studentId}
            </Text>

            {/* Major + Semester */}
            <Text
                fz={13}
                c="dimmed"
                style={{ whiteSpace: "nowrap" }}
            >
                {student.major ?? "—"} · Sem{" "}
                {student.currentSemester ?? "—"}
            </Text>

            {/* Advising reason */}
            <Text fz={13} c="dark.6" truncate>
                {reasons[0] ?? "—"}
                {reasons.length > 1 && (
                    <Text component="span" fz={12} c="dimmed">
                        {" "}
                        +{reasons.length - 1}
                    </Text>
                )}
            </Text>

            {/* Advisor */}
            <Text fz={13} c="dimmed" truncate>
                {student.assignedAdvisor?.fullName ?? "Unassigned"}
            </Text>

            {/* Workflow status + blocking step */}
            <Box style={{ minWidth: 0 }}>
                <StatusPill
                    label={workflowStatus}
                    color={getWorkflowColor(workflowStatus)}
                />

                <Text
        fz={12}
        mt={4}
        c={blockingStep ? "red.7" : "dimmed"}
        style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
        }}
        lineClamp={2}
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
            </Box>

            {/* Updated */}
            <Text
                fz={13}
                c="dimmed"
                style={{ whiteSpace: "nowrap" }}
            >
                {formatRelativeTime(student.lastUpdated)}
            </Text>

            {/* Arrow */}
            <Flex justify="flex-end">
                <IconChevronRight
                    size={18}
                    color="var(--mantine-color-dark-5)"
                />
            </Flex>
        </Box>
    );
}

function StatusPill({
    label,
    color,
}: {
    label: string;
    color: string;
}) {
    return (
        <Badge
            variant="light"
            radius="xl"
            size="lg"
            color={color}
            tt="none"
            fw={500}
            style={{ maxWidth: "100%" }}
            styles={{
                label: {
                    overflow: "visible",
                    textOverflow: "clip",
                },
            }}
        >
            {label}
        </Badge>
    );
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function getWorkflowColor(status: string): string {
    switch (status) {
        case "Not Started":
            return "gray";

        case "Draft":
        case "Ready for Student Review":
            return "blue";

        case "Change Request Pending":
        case "Pending Approval":
            return "orange";

        case "Awaiting Payment Choice":
            return "yellow";

        case "Deferred to Next Installment":
            return "grape";

        case "Ready to Process":
            return "teal";

        case "Processed":
            return "green";

        case "Reopened":
            return "red";

        default:
            return "blue";
    }
}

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