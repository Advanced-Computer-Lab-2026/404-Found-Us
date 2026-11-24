import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Card,
    Center,
    Group,
    Loader,
    Modal,
    Pagination,
    Select,
    SimpleGrid,
    Stack,
    Table,
    Tabs,
    Text,
    TextInput,
    UnstyledButton,
} from "@mantine/core";
import { IconArrowUpRight, IconChevronRight, IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { getStudents, type StudentDirectoryEntry } from "../api/students.ts";
import {
    formatSlot,
    getSlotChangeRequests,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { listExitExamRequests, type ExitExamRequest } from "../api/exitExams.ts";
import {
    getSubmittedGraduationPlans,
    type SubmittedPlanSummary,
} from "../api/graduationPlans.ts";
import {
    getExtraHoursRequests,
    type CoordinatorExtraHoursRequest,
} from "../api/extraHours.ts";
import { fetchRemovalRequests, type RemovalRequestRow } from "../api/removalRequests.ts";
import {
    getStudentSwapDetails,
    getSwapRequests,
    type StaffSwapRequest,
    type StudentSwapDetail,
} from "../api/swaps.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDate } from "../utils/format.ts";
import { LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { statusColor } from "../utils/status.ts";
import { Paged } from "../components/ui/Paged.tsx";

/*
 * Req 122: the Coordinator's pending-work dashboard. It reads the existing
 * student, slot-change and swap APIs (no backend change) and groups them by
 * student type, request type and Advisor, one tab each. Every row is a count;
 * clicking it expands the students or requests behind it right under the row,
 * and clicking again collapses it. One row is open at a time.
 */

// Req 6: every workflow status, so a status with no students still shows as 0.
const NORMAL_STATUSES = [
    "Schedule Assigned",
    "Swap Request Open",
    "Swap Completed",
    "Swap Withdrawn",
    "Swap Expired",
];
const ADVISING_STATUSES = [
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
];

// Statuses where nothing is waiting; every other status is pending work.
const SETTLED_STATUSES = new Set([
    "Schedule Assigned",
    "Swap Completed",
    "Swap Withdrawn",
    "Swap Expired",
    "Processed",
]);

function isPending(student: StudentDirectoryEntry): boolean {
    return !SETTLED_STATUSES.has(student.workflowStatus);
}

// Normal-student statuses whose quick action shows the student's swap details.
const SWAP_DETAIL_STATUSES = new Set(["Swap Completed", "Swap Withdrawn", "Swap Expired"]);

// Req 122: the quick action for a student row, where the coordinator views or resolves it.
// It either links to a page (`to`) or opens the swap-details pop-up (`swapsOf`).
function studentAction(
    student: StudentDirectoryEntry,
): { label: string; to?: string; swapsOf?: StudentDirectoryEntry } {
    const id = encodeURIComponent(student.studentId);
    if (student.studentType === "Advising") {
        const to = `/advising-students/${id}/schedule`;
        if (student.workflowStatus === "Processed") return { label: "View processed schedule", to };
        if (student.workflowStatus === "Change Request Pending") return { label: "Review change request", to };
        return { label: "Open schedule", to };
    }
    if (student.workflowStatus === "Schedule Assigned") {
        return { label: "View schedule", to: `/advising-students/${id}/schedule` };
    }
    if (student.workflowStatus === "Swap Request Open") return { label: "Review swap", to: "/swap-requests" };
    if (SWAP_DETAIL_STATUSES.has(student.workflowStatus)) {
        return { label: "View swap details", swapsOf: student };
    }
    return { label: "View student", to: `/students/${id}` };
}

/** Req 122: a pop-up with one normal student's swaps in any status. */
function SwapDetailsModal({
    student,
    onClose,
}: {
    student: StudentDirectoryEntry | null;
    onClose: () => void;
}) {
    const [requests, setRequests] = useState<StudentSwapDetail[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!student) return;
        let cancelled = false;
        getStudentSwapDetails(student.studentId)
            .then((result) => {
                if (!cancelled) setRequests(result.requests);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [student]);

    return (
        <Modal
            opened={student !== null}
            onClose={onClose}
            title={student ? `Swap details · ${student.fullName} (${student.studentId})` : ""}
            size="lg"
            styles={{ title: { fontWeight: 600 } }}
        >
            {error && <ErrorState message={error} />}
            {!requests && !error && (
                <LoadingState variant="list" />
            )}
            {requests && requests.length === 0 && (
                <Text c="dimmed" fz="sm">
                    No swap requests.
                </Text>
            )}
            {requests && requests.length > 0 && (
                <Paged items={requests} noun="request">
                    {(shown) => (
                        <Stack gap={10}>
                            {shown.map((request) => (
                                <Box
                                    key={request.id}
                                    p={12}
                                    style={{ borderRadius: 12, border: "1px solid var(--mantine-color-gray-2)" }}
                                >
                                    <Group justify="space-between" mb={6}>
                                        <Group gap={8}>
                                            <StatusBadge status={request.status} />
                                            <Text fz="xs" c="dimmed">
                                                {request.term ?? "Unknown term"}
                                            </Text>
                                        </Group>
                                        <Text fz="xs" c="dimmed">
                                            {request.role}
                                        </Text>
                                    </Group>
                                    <Text fz="sm">
                                        Group <b>{request.fromGroup || "-"}</b> →{" "}
                                        {request.desiredGroups.length ? request.desiredGroups.join(", ") : "-"}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        {plural(request.courseCodes.length, "course")}: {request.courseCodes.join(", ")}
                                    </Text>
                                    {request.otherStudent && (
                                        <Text fz="xs">
                                            {request.role === "Requested the swap" ? "Completed by" : "Requested by"}{" "}
                                            {request.otherStudent.fullName}
                                            {request.otherStudent.studentId ? ` (${request.otherStudent.studentId})` : ""}
                                        </Text>
                                    )}
                                    <Text fz="xs" c="dimmed" mt={4}>
                                        Submitted {formatDate(request.createdAt)}
                                        {request.completedAt ? ` · Completed ${formatDate(request.completedAt)}` : ""}
                                        {request.withdrawnAt ? ` · Withdrawn ${formatDate(request.withdrawnAt)}` : ""}
                                    </Text>
                                </Box>
                            ))}
                        </Stack>
                    )}
                </Paged>
            )}
        </Modal>
    );
}

// A small button in a table row; stopPropagation keeps the row's own click from firing too.
function ActionButton({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <Button
            size="xs"
            variant="light"
            color="brand"
            onClick={(event) => {
                event.stopPropagation();
                onClick();
            }}
        >
            {label}
        </Button>
    );
}

interface DashboardData {
    students: StudentDirectoryEntry[];
    slotChanges: StaffSlotChangeRequest[];
    swaps: StaffSwapRequest[];
}

interface ActionQueueData {
    exitExams: ExitExamRequest[] | null;
    graduationPlans: SubmittedPlanSummary[] | null;
    extraHours: CoordinatorExtraHoursRequest[] | null;
    removals: RemovalRequestRow[] | null;
}

type ActionQueueKey = keyof ActionQueueData;

const EMPTY_ACTION_QUEUES: ActionQueueData = {
    exitExams: null,
    graduationPlans: null,
    extraHours: null,
    removals: null,
};

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function ageLabel(iso: string | null): string {
    if (!iso) return "Age unavailable";
    const time = new Date(iso).getTime();
    if (!Number.isFinite(time)) return "Age unavailable";
    const days = Math.max(0, Math.floor((Date.now() - time) / 86_400_000));
    return days === 0 ? "Waiting since today" : `Waiting ${days}d`;
}

function oldestDate(values: string[]): string | null {
    const valid = values.filter((value) => Number.isFinite(new Date(value).getTime()));
    return valid.length
        ? valid.reduce((oldest, value) =>
              new Date(value).getTime() < new Date(oldest).getTime() ? value : oldest,
          )
        : null;
}

/* ------------------------------------------------------------------------ */
/* Count card: a compact clickable tile ("Draft / 3 students"). Cards sit in  */
/* a grid; the selected card's details open directly below the grid.         */
/* ------------------------------------------------------------------------ */

function CountCard(props: {
    label: string;
    count: number;
    unit: string;
    color: string;
    detail?: string;
    selected: boolean;
    onToggle: () => void;
}) {
    const empty = props.count === 0;
    return (
        <UnstyledButton
            onClick={props.onToggle}
            disabled={empty}
            px={12}
            py={10}
            style={{
                borderRadius: 12,
                border: `1px solid ${props.selected ? "var(--mantine-color-brand-5)" : "var(--mantine-color-gray-2)"}`,
                background: props.selected ? "var(--mantine-color-brand-0)" : undefined,
                cursor: empty ? "default" : "pointer",
                opacity: empty ? 0.45 : 1,
            }}
        >
            <Group justify="space-between" wrap="nowrap" gap={8}>
                <Box miw={0}>
                    <Text fz="xs" fw={500} truncate>
                        {props.label}
                    </Text>
                    <Text fz="xs" c="dimmed" truncate>
                        {props.detail ?? plural(props.count, props.unit)}
                    </Text>
                </Box>
                <Group gap={4} wrap="nowrap">
                    <Badge variant="light" color={empty ? "gray" : props.color} size="lg">
                        {props.count}
                    </Badge>
                    {!empty && (
                        <IconChevronRight
                            size={14}
                            style={{
                                opacity: 0.5,
                                transition: "transform 150ms ease",
                                transform: props.selected ? "rotate(90deg)" : undefined,
                            }}
                        />
                    )}
                </Group>
            </Group>
        </UnstyledButton>
    );
}

interface ActionQueueItem {
    key: string;
    title: string;
    detail: string;
    count: number | null;
    oldestAt: string | null;
    onReview: () => void;
}

function ActionQueueCard({
    item,
    loading,
}: {
    item: ActionQueueItem;
    loading: boolean;
}) {
    return (
        <Card withBorder radius="md" p="sm" style={{ minWidth: 0 }}>
            <Group justify="space-between" align="flex-start" wrap="nowrap">
                <Box miw={0}>
                    <Text fz="xs" fw={600} lineClamp={1}>
                        {item.title}
                    </Text>
                    <Text fz="xs" c="dimmed" lineClamp={2} mt={2}>
                        {item.detail}
                    </Text>
                </Box>
                <Badge
                    variant="light"
                    color={item.count === null ? "gray" : item.count > 0 ? "orange" : "green"}
                    size="lg"
                >
                    {item.count ?? (loading ? "…" : "—")}
                </Badge>
            </Group>
            <Group justify="space-between" mt="sm" wrap="nowrap">
                <Text fz="xs" c={item.count ? "orange.8" : "dimmed"}>
                    {item.count === null
                        ? loading
                            ? "Loading count"
                            : "Count unavailable"
                        : item.count === 0
                          ? "No pending work"
                          : ageLabel(item.oldestAt)}
                </Text>
                <Button
                    size="compact-sm"
                    variant="subtle"
                    rightSection={<IconArrowUpRight size={14} />}
                    onClick={item.onReview}
                >
                    Review
                </Button>
            </Group>
        </Card>
    );
}

/** The details block under a card grid: a title line plus the table. */
function Details({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Box mt={12} p={12} style={{ borderRadius: 12, border: "1px solid var(--mantine-color-gray-2)" }}>
            <Text fz="xxs" fw={600} c="dimmed" tt="uppercase" lts={0.5} mb={6}>
                {title}
            </Text>
            {children}
        </Box>
    );
}

const CARD_COLS = { base: 1, xs: 2, md: 3, xl: 4 };

/* ------------------------------------------------------------------------ */
/* Detail tables                                                             */
/* ------------------------------------------------------------------------ */

function StudentsTable({
    students,
    awaitingActionOf,
    onOpen,
    onGo,
    onSwaps,
}: {
    students: StudentDirectoryEntry[];
    awaitingActionOf: (student: StudentDirectoryEntry) => string[];
    onOpen: (studentId: string | null | undefined) => void;
    onGo: (to: string) => void;
    onSwaps: (student: StudentDirectoryEntry) => void;
}) {
    return (
        <Paged items={students} noun="student" resetKey={students[0]?.id}>
            {(shown) => (
                <Table.ScrollContainer minWidth={720}>
                    <Table verticalSpacing={6} fz="xs" highlightOnHover>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Student</Table.Th>
                                <Table.Th>Type</Table.Th>
                                <Table.Th>Advisor</Table.Th>
                                <Table.Th>Workflow status</Table.Th>
                                <Table.Th>Blocking step</Table.Th>
                                <Table.Th>Awaiting action</Table.Th>
                                <Table.Th>Last update</Table.Th>
                                <Table.Th>Quick action</Table.Th>
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {shown.map((student) => {
                                const awaiting = awaitingActionOf(student);
                                const action = studentAction(student);
                                return (
                                    <Table.Tr
                                        key={student.id}
                                        style={{ cursor: "pointer" }}
                                        onClick={() => onOpen(student.studentId)}
                                    >
                                        <Table.Td>
                                            <Text fz="xs" fw={500}>
                                                {student.fullName}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                {student.studentId}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>{student.studentType}</Table.Td>
                                        <Table.Td>{student.assignedAdvisor?.fullName ?? "-"}</Table.Td>
                                        <Table.Td>
                                            <StatusBadge status={student.workflowStatus} />
                                        </Table.Td>
                                        <Table.Td c={student.blockingStep ? undefined : "dimmed"}>
                                            {student.blockingStep ?? "-"}
                                        </Table.Td>
                                        <Table.Td c={awaiting.length ? undefined : "dimmed"}>
                                            {awaiting.length ? awaiting.join(", ") : "-"}
                                        </Table.Td>
                                        <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                            {formatDate(student.lastUpdated)}
                                        </Table.Td>
                                        <Table.Td>
                                            <ActionButton
                                                label={action.label}
                                                onClick={() => {
                                                    if (action.swapsOf) onSwaps(action.swapsOf);
                                                    else if (action.to) onGo(action.to);
                                                }}
                                            />
                                        </Table.Td>
                                    </Table.Tr>
                                );
                            })}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            )}
        </Paged>
    );
}

function SlotChangesTable({
    requests,
    onOpen,
    onGo,
}: {
    requests: StaffSlotChangeRequest[];
    onOpen: (studentId: string | null | undefined) => void;
    onGo: (to: string) => void;
}) {
    return (
        <Paged items={requests} noun="request" resetKey={requests[0]?.id}>
            {(shown) => (
                <Table.ScrollContainer minWidth={720}>
                    <Table verticalSpacing={6} fz="xs" highlightOnHover>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Student</Table.Th>
                                <Table.Th>Advisor</Table.Th>
                                <Table.Th>Course</Table.Th>
                                <Table.Th>Current slot</Table.Th>
                                <Table.Th>Status</Table.Th>
                                <Table.Th>Submitted</Table.Th>
                                <Table.Th>Quick action</Table.Th>
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {shown.map((request) => {
                                return (
                                    <Table.Tr
                                        key={request.id}
                                        style={{ cursor: "pointer" }}
                                        onClick={() => onOpen(request.student?.studentId)}
                                    >
                                        <Table.Td>
                                            <Text fz="xs" fw={500}>
                                                {request.student?.fullName ?? "Unknown student"}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                {request.student?.studentId ?? "-"}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>{request.advisor?.fullName ?? "-"}</Table.Td>
                                        <Table.Td>
                                            <Text fz="xs" fw={500}>
                                                {request.courseCode} {request.sessionType}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                {request.courseName}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>{formatSlot(request.currentSlot)}</Table.Td>
                                        <Table.Td>
                                            <StatusBadge status={request.status} />
                                        </Table.Td>
                                        <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                            {formatDate(request.createdAt)}
                                        </Table.Td>
                                        <Table.Td>
                                            {request.status === "pending" ? (
                                                <ActionButton
                                                    label="Review slot change"
                                                    onClick={() => onGo("/slot-change-review")}
                                                />
                                            ) : (
                                                <Text fz="xs" c="dimmed">
                                                    -
                                                </Text>
                                            )}
                                        </Table.Td>
                                    </Table.Tr>
                                );
                            })}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            )}
        </Paged>
    );
}

function SwapsTable({
    requests,
    onOpen,
    onGo,
}: {
    requests: StaffSwapRequest[];
    onOpen: (studentId: string | null | undefined) => void;
    onGo: (to: string) => void;
}) {
    return (
        <Paged items={requests} noun="request" resetKey={requests[0]?.id}>
            {(shown) => (
                <Table.ScrollContainer minWidth={560}>
                    <Table verticalSpacing={6} fz="xs" highlightOnHover>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Student</Table.Th>
                                <Table.Th>From group</Table.Th>
                                <Table.Th>To group</Table.Th>
                                <Table.Th>Courses</Table.Th>
                                <Table.Th>Submitted</Table.Th>
                                <Table.Th>Quick action</Table.Th>
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {shown.map((request) => (
                                <Table.Tr
                                    key={request.id}
                                    style={{ cursor: "pointer" }}
                                    onClick={() => onOpen(request.student?.studentId)}
                                >
                                    <Table.Td>
                                        <Text fz="xs" fw={500}>
                                            {request.student?.fullName ?? "Unknown student"}
                                        </Text>
                                        <Text fz="xs" c="dimmed">
                                            {request.student?.studentId ?? "-"}
                                        </Text>
                                    </Table.Td>
                                    <Table.Td>{request.fromGroup || "-"}</Table.Td>
                                    <Table.Td fw={500}>{request.toGroup}</Table.Td>
                                    <Table.Td c="dimmed">{plural(request.courseCodes.length, "course")}</Table.Td>
                                    <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                        {formatDate(request.createdAt)}
                                    </Table.Td>
                                    <Table.Td>
                                        <ActionButton label="Review swap" onClick={() => onGo("/swap-requests")} />
                                    </Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            )}
        </Paged>
    );
}

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

export function PendingWorkDashboardPage() {
    const navigate = useNavigate();
    const [data, setData] = useState<DashboardData | null>(null);
    const [actionQueues, setActionQueues] = useState<ActionQueueData>(EMPTY_ACTION_QUEUES);
    const [queueErrors, setQueueErrors] = useState<Partial<Record<ActionQueueKey, string>>>({});
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<string | null>("overview");
    // The Normal / Advising sub-tab inside "By student type".
    const [typeTab, setTypeTab] = useState<string | null>("normal");
    // Which row is expanded; one at a time keeps the page short.
    const [openRow, setOpenRow] = useState<string | null>(null);
    // The normal student whose swap details are shown in the pop-up.
    const [swapsOf, setSwapsOf] = useState<StudentDirectoryEntry | null>(null);
    const [search, setSearch] = useState("");
    const [studentFilter, setStudentFilter] = useState<string | null>("all");
    const [page, setPage] = useState(1);
    const [showResolvedRequests, setShowResolvedRequests] = useState(false);

    useEffect(() => {
        let cancelled = false;

        const coreLoad = Promise.all([getStudents(), getSlotChangeRequests(), getSwapRequests()])
            .then(([students, slotChanges, swaps]) =>
                !cancelled && setData({ students, slotChanges: slotChanges.requests, swaps: swaps.requests }),
            )
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });

        const queueLoad = Promise.allSettled([
            listExitExamRequests("pending"),
            getSubmittedGraduationPlans({ status: "submitted" }),
            getExtraHoursRequests({ status: "Pending" }),
            fetchRemovalRequests({ status: "Pending" }),
        ]).then(([exitExams, graduationPlans, extraHours, removals]) => {
            if (cancelled) return;
            const results = [exitExams, graduationPlans, extraHours, removals] as const;
            const values: ActionQueueData = {
                exitExams: exitExams.status === "fulfilled" ? exitExams.value.items : null,
                graduationPlans:
                    graduationPlans.status === "fulfilled" ? graduationPlans.value : null,
                extraHours:
                    extraHours.status === "fulfilled" ? extraHours.value.requests : null,
                removals: removals.status === "fulfilled" ? removals.value : null,
            };
            const errors: Partial<Record<ActionQueueKey, string>> = {};
            const keys: ActionQueueKey[] = [
                "exitExams",
                "graduationPlans",
                "extraHours",
                "removals",
            ];
            results.forEach((result, index) => {
                if (result.status === "rejected") {
                    errors[keys[index]!] = errorMessage(result.reason);
                }
            });
            setActionQueues(values);
            setQueueErrors(errors);
        });

        void Promise.all([coreLoad, queueLoad]).finally(() => {
            if (!cancelled) {
                setLoading(false);
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const header = (
        <AppHeader
            title="Pending work"
            subtitle="Prioritized coordinator queues, workflow status, and advising workload"
        />
    );

    if (error && !data) {
        return (
            <Stack gap={24}>
                {header}
                <Alert color="red" title="Could not load student workflow data">
                    {error}
                </Alert>
            </Stack>
        );
    }

    if (!data) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                {header}
                <LoadingState variant="list" />
            </Stack>
        );
    }

    const { students, slotChanges, swaps } = data;
    const normal = students.filter((s) => s.studentType === "Normal");
    const advising = students.filter((s) => s.studentType === "Advising");

    // Requests awaiting action, looked up by student ID.
    const pendingSlotChanges = slotChanges.filter((r) => r.status === "pending");
    const resolvedSlotChanges = slotChanges.filter((r) => r.status !== "pending");
    const openSwaps = swaps.filter((r) => r.status === "Open");
    const slotChangeCount = new Map<string, number>();
    for (const request of pendingSlotChanges) {
        const id = request.student?.studentId;
        if (id) slotChangeCount.set(id, (slotChangeCount.get(id) ?? 0) + 1);
    }
    const openSwapIds = new Set(openSwaps.map((r) => r.student?.studentId));
    const changeRequests = advising.filter((s) => s.workflowStatus === "Change Request Pending");
    const pendingExitExams = actionQueues.exitExams ?? [];
    const pendingGraduationPlans = actionQueues.graduationPlans ?? [];
    const pendingExtraHours = actionQueues.extraHours ?? [];
    const pendingRemovals = actionQueues.removals ?? [];

    function awaitingActionOf(student: StudentDirectoryEntry): string[] {
        const labels: string[] = [];
        if (openSwapIds.has(student.studentId)) labels.push("Whole-schedule swap");
        const slots = slotChangeCount.get(student.studentId) ?? 0;
        if (slots > 0) labels.push(plural(slots, "slot change"));
        if (student.workflowStatus === "Change Request Pending") labels.push("Change request");
        return labels;
    }

    // By Advisor: each advisor with assigned advising students, plus "No advisor".
    const byAdvisor = new Map<string, { id: string | null; name: string; students: StudentDirectoryEntry[] }>();
    for (const student of advising) {
        const key = student.assignedAdvisor?.id ?? "none";
        const group = byAdvisor.get(key) ?? {
            id: student.assignedAdvisor?.id ?? null,
            name: student.assignedAdvisor?.fullName ?? "No advisor assigned",
            students: [],
        };
        group.students.push(student);
        byAdvisor.set(key, group);
    }
    const advisorGroups = [...byAdvisor.values()].sort((a, b) => a.name.localeCompare(b.name));

    const totals = [
        { label: "Students", count: students.length, color: "brand" },
        { label: "With pending work", count: students.filter(isPending).length, color: "orange" },
        { label: "With a blocking step", count: students.filter((s) => s.blockingStep).length, color: "red" },
        {
            label: "With requests awaiting action",
            count: students.filter((s) => awaitingActionOf(s).length > 0).length,
            color: "orange",
        },
    ];

    const openStudent = (studentId: string | null | undefined) => {
        if (studentId) navigate(`/students/${studentId}`);
    };
    const go = (to: string) => navigate(to);
    const toggle = (key: string) => setOpenRow((current) => (current === key ? null : key));

    const actionQueueItems: ActionQueueItem[] = [
        {
            key: "swaps",
            title: "Whole-schedule swaps",
            detail: "Normal students waiting for a swap decision",
            count: openSwaps.length,
            oldestAt: oldestDate(openSwaps.map((request) => request.createdAt)),
            onReview: () => go("/swap-requests"),
        },
        {
            key: "slot-changes",
            title: "Slot changes",
            detail: "Requests waiting for advisor review",
            count: pendingSlotChanges.length,
            oldestAt: oldestDate(pendingSlotChanges.map((request) => request.createdAt)),
            onReview: () => go("/slot-change-review"),
        },
        {
            key: "schedule-changes",
            title: "Schedule change requests",
            detail: "Advising students who returned a draft",
            count: changeRequests.length,
            oldestAt: oldestDate(changeRequests.map((student) => student.lastUpdated)),
            onReview: () => {
                setTab("request");
                setOpenRow("change-requests");
            },
        },
        {
            key: "exit-exams",
            title: "Exit-exam requests",
            detail: "Pending coordinator decisions",
            count: actionQueues.exitExams === null ? null : pendingExitExams.length,
            oldestAt: oldestDate(pendingExitExams.map((request) => request.createdAt)),
            onReview: () => go("/exit-exam-requests"),
        },
        {
            key: "graduation-plans",
            title: "Graduation plans",
            detail: "Submitted plans awaiting review",
            count: actionQueues.graduationPlans === null ? null : pendingGraduationPlans.length,
            oldestAt: oldestDate(
                pendingGraduationPlans.flatMap((plan) => (plan.submittedAt ? [plan.submittedAt] : [])),
            ),
            onReview: () => go("/graduation-plans/submitted"),
        },
        {
            key: "extra-hours",
            title: "Extra-hours requests",
            detail: "Pending advisor requests",
            count: actionQueues.extraHours === null ? null : pendingExtraHours.length,
            oldestAt: oldestDate(pendingExtraHours.map((request) => request.createdAt)),
            onReview: () => go("/extra-hours-requests"),
        },
        {
            key: "removals",
            title: "Removal requests",
            detail: "Pending course-removal decisions",
            count: actionQueues.removals === null ? null : pendingRemovals.length,
            oldestAt: oldestDate(pendingRemovals.map((request) => request.submissionDate)),
            onReview: () => go("/removal-requests"),
        },
    ].sort((a, b) => {
        if (!a.oldestAt && !b.oldestAt) return 0;
        if (!a.oldestAt) return 1;
        if (!b.oldestAt) return -1;
        return new Date(a.oldestAt).getTime() - new Date(b.oldestAt).getTime();
    });

    const filteredStudents = students.filter((student) => {
        const searchText =
            `${student.fullName} ${student.studentId} ${student.assignedAdvisor?.fullName ?? ""} ${student.workflowStatus}`.toLowerCase();
        const matchesSearch = searchText.includes(search.trim().toLowerCase());
        const matchesFilter =
            studentFilter === "pending"
                ? isPending(student)
                : studentFilter === "blocked"
                  ? Boolean(student.blockingStep)
                  : studentFilter === "requests"
                    ? awaitingActionOf(student).length > 0
                    : true;
        return matchesSearch && matchesFilter;
    });
    const pageSize = 10;
    const pages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
    const currentPage = Math.min(page, pages);
    const pageStudents = filteredStudents.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    // A grid of status cards for one student type, with the selected status's
    // students shown right under the grid.
    const statusGrid = (keyPrefix: string, title: string, list: StudentDirectoryEntry[], statuses: string[]) => {
        const selected = statuses.find((status) => openRow === `${keyPrefix}:${status}`);
        const selectedStudents = selected ? list.filter((s) => s.workflowStatus === selected) : [];
        return (
            <Box>
                <Text fz="xxs" fw={600} c="dimmed" tt="uppercase" lts={0.5} mb={6}>
                    {title} · {plural(list.length, "student")}
                </Text>
                <SimpleGrid cols={CARD_COLS} spacing={8}>
                    {statuses.map((status) => {
                        const matching = list.filter((s) => s.workflowStatus === status);
                        const key = `${keyPrefix}:${status}`;
                        return (
                            <CountCard
                                key={key}
                                label={status}
                                count={matching.length}
                                unit="student"
                                color={statusColor(status)}
                                selected={openRow === key}
                                onToggle={() => toggle(key)}
                            />
                        );
                    })}
                </SimpleGrid>
                {selected && (
                    <Details title={`${title}: ${selected} · ${plural(selectedStudents.length, "student")}`}>
                        <StudentsTable
                            students={selectedStudents}
                            awaitingActionOf={awaitingActionOf}
                            onOpen={openStudent}
                            onGo={go}
                            onSwaps={setSwapsOf}
                        />
                    </Details>
                )}
            </Box>
        );
    };

    // The request-type cards and what each one expands to.
    const requestCards = [
        {
            key: "swaps",
            label: "Whole-schedule swaps",
            detail: `${plural(openSwaps.length, "open request")} from normal students`,
            count: openSwaps.length,
            color: "orange",
            table: <SwapsTable requests={openSwaps} onOpen={openStudent} onGo={go} />,
        },
        {
            key: "slots-pending",
            label: "Slot changes · pending",
            detail: `${plural(pendingSlotChanges.length, "request")} awaiting a decision`,
            count: pendingSlotChanges.length,
            color: "orange",
            table: <SlotChangesTable requests={pendingSlotChanges} onOpen={openStudent} onGo={go} />,
        },
        {
            key: "change-requests",
            label: "Schedule change requests",
            detail: `${plural(changeRequests.length, "advising student")} sent a draft back`,
            count: changeRequests.length,
            color: "orange",
            table: (
                <StudentsTable
                    students={changeRequests}
                    awaitingActionOf={awaitingActionOf}
                    onOpen={openStudent}
                    onGo={go}
                    onSwaps={setSwapsOf}
                />
            ),
        },
    ];
    const selectedRequest = requestCards.find((card) => card.key === openRow);

    const selectedAdvisor = advisorGroups.find((group) => openRow === `advisor:${group.id ?? "none"}`);

    return (
        <Stack gap={16}>
            {header}

            {error && data && (
                <Alert color="red" title="Student workflow data could not be refreshed">
                    Showing the last successfully loaded student, swap, and slot-change data.{" "}
                    {error}
                </Alert>
            )}
            {Object.entries(queueErrors).map(([key, message]) => (
                <Alert key={key} color="red" title={`${key.replace(/([A-Z])/g, " $1")} count unavailable`}>
                    {message} Reload the page to try again.
                </Alert>
            ))}

            <Box className="coordinator-surface" bg="white" p={16} style={{ borderRadius: 16 }}>
                <Group justify="space-between" mb={12}>
                    <Box>
                        <Text fz="md" fw={700}>
                            Needs action
                        </Text>
                        <Text fz="xs" c="dimmed">
                            Pending work across coordinator queues, ordered by oldest available item
                        </Text>
                    </Box>
                    {loading && <Loader size="sm" color="brand" />}
                </Group>
                <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing={8}>
                    {actionQueueItems.map((item) => (
                        <ActionQueueCard key={item.key} item={item} loading={loading} />
                    ))}
                </SimpleGrid>
            </Box>

            {/* Totals */}
            <SimpleGrid cols={{ base: 2, md: 4 }} spacing={12}>
                {totals.map(({ label, count, color }) => (
                    <UnstyledButton
                        key={label}
                        aria-label={`Filter student overview: ${label}`}
                        onClick={() => {
                            const filters = ["all", "pending", "blocked", "requests"];
                            setStudentFilter(filters[totals.findIndex((item) => item.label === label)] ?? "all");
                            setPage(1);
                            setTab("overview");
                        }}
                        bg="white"
                        py={16}
                        px={12}
                        style={{ borderRadius: 16, textAlign: "center" }}
                    >
                        <Text fz="xxl" fw={600} c={color} lh={1.1}>
                            {count}
                        </Text>
                        <Text fz="xs" c="dimmed" mt={4}>
                            {label}
                        </Text>
                    </UnstyledButton>
                ))}
            </SimpleGrid>

            {/* The three groupings, one tab each; rows expand in place */}
            <Box className="coordinator-surface" bg="white" px={20} py={16} style={{ borderRadius: 16 }}>
                <Tabs
                    value={tab}
                    onChange={(value) => {
                        setTab(value);
                        setOpenRow(null);
                    }}
                    color="brand"
                >
                    <Tabs.List mb={8}>
                        <Tabs.Tab value="overview" fz="md" fw={500} py={14} px={20}>
                            Student overview
                        </Tabs.Tab>
                        <Tabs.Tab value="type" fz="md" fw={500} py={14} px={20}>
                            By student type
                        </Tabs.Tab>
                        <Tabs.Tab value="request" fz="md" fw={500} py={14} px={20}>
                            By request type
                        </Tabs.Tab>
                        <Tabs.Tab value="advisor" fz="md" fw={500} py={14} px={20}>
                            By Advisor
                        </Tabs.Tab>
                    </Tabs.List>

                    <Tabs.Panel value="overview">
                        <Group align="flex-end" mb={12}>
                            <TextInput
                                aria-label="Search students"
                                placeholder="Search students, IDs, advisors, or workflow status"
                                leftSection={<IconSearch size={16} />}
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.currentTarget.value);
                                    setPage(1);
                                }}
                                style={{ flex: 1, minWidth: 240 }}
                            />
                            <Select
                                aria-label="Filter student overview"
                                label="Show"
                                value={studentFilter}
                                onChange={(value) => {
                                    setStudentFilter(value);
                                    setPage(1);
                                }}
                                data={[
                                    { value: "all", label: "All students" },
                                    { value: "pending", label: "Pending work" },
                                    { value: "blocked", label: "Blocking step" },
                                    { value: "requests", label: "Awaiting action" },
                                ]}
                                w={200}
                            />
                        </Group>
                        {pageStudents.length ? (
                            <StudentsTable
                                students={pageStudents}
                                awaitingActionOf={awaitingActionOf}
                                onOpen={openStudent}
                                onGo={go}
                                onSwaps={setSwapsOf}
                            />
                        ) : (
                            <Center py={32}>
                                <Text c="dimmed" fz="xs">
                                    No students match this search and filter.
                                </Text>
                            </Center>
                        )}
                        <Group justify="space-between" mt={12}>
                            <Text fz="xs" c="dimmed">
                                {filteredStudents.length} students · Page {currentPage} of {pages}
                            </Text>
                            <Pagination
                                size="sm"
                                total={pages}
                                value={currentPage}
                                onChange={setPage}
                            />
                        </Group>
                    </Tabs.Panel>

                    <Tabs.Panel value="type">
                        <Tabs
                            value={typeTab}
                            onChange={(value) => {
                                setTypeTab(value);
                                setOpenRow(null);
                            }}
                            variant="pills"
                            color="brand"
                        >
                            <Tabs.List mb={12}>
                                <Tabs.Tab value="normal" fz="sm" py={10} px={18}>
                                    Normal students · {normal.length}
                                </Tabs.Tab>
                                <Tabs.Tab value="advising" fz="sm" py={10} px={18}>
                                    Advising students · {advising.length}
                                </Tabs.Tab>
                            </Tabs.List>
                            <Tabs.Panel value="normal">
                                {statusGrid("normal", "Normal students", normal, NORMAL_STATUSES)}
                            </Tabs.Panel>
                            <Tabs.Panel value="advising">
                                {statusGrid("advising", "Advising students", advising, ADVISING_STATUSES)}
                            </Tabs.Panel>
                        </Tabs>
                    </Tabs.Panel>

                    <Tabs.Panel value="request">
                        <SimpleGrid cols={CARD_COLS} spacing={8}>
                            {requestCards.map((card) => (
                                <CountCard
                                    key={card.key}
                                    label={card.label}
                                    count={card.count}
                                    unit="request"
                                    detail={card.detail}
                                    color={card.color}
                                    selected={openRow === card.key}
                                    onToggle={() => toggle(card.key)}
                                />
                            ))}
                        </SimpleGrid>
                        {selectedRequest && (
                            <Details title={`${selectedRequest.label} · ${selectedRequest.detail}`}>
                                {selectedRequest.table}
                            </Details>
                        )}
                        <Button
                            variant="subtle"
                            size="compact-sm"
                            mt={12}
                            onClick={() => setShowResolvedRequests((shown) => !shown)}
                        >
                            {showResolvedRequests ? "Hide" : "Show"} resolved slot changes (
                            {resolvedSlotChanges.length})
                        </Button>
                        {showResolvedRequests && (
                            <Details
                                title={`Resolved slot changes · ${plural(resolvedSlotChanges.length, "request")}`}
                            >
                                {resolvedSlotChanges.length ? (
                                    <SlotChangesTable
                                        requests={resolvedSlotChanges}
                                        onOpen={openStudent}
                                        onGo={go}
                                    />
                                ) : (
                                    <Text fz="xs" c="dimmed">
                                        No resolved slot-change requests.
                                    </Text>
                                )}
                            </Details>
                        )}
                    </Tabs.Panel>

                    <Tabs.Panel value="advisor">
                        {advisorGroups.length === 0 ? (
                            <Text c="dimmed" fz="sm">
                                No advising students yet.
                            </Text>
                        ) : (
                            <>
                                <SimpleGrid cols={CARD_COLS} spacing={8}>
                                    {advisorGroups.map((group) => {
                                        const pending = group.students.filter(isPending).length;
                                        const slots = pendingSlotChanges.filter(
                                            (r) => (r.advisor?.id ?? null) === group.id,
                                        ).length;
                                        const parts = [plural(group.students.length, "student"), `${pending} pending`];
                                        if (slots > 0) parts.push(plural(slots, "slot change"));
                                        return (
                                            <CountCard
                                                key={group.id ?? "none"}
                                                label={group.name}
                                                count={pending}
                                                unit="pending"
                                                detail={parts.join(" · ")}
                                                color={pending ? "orange" : "green"}
                                                selected={openRow === `advisor:${group.id ?? "none"}`}
                                                onToggle={() => toggle(`advisor:${group.id ?? "none"}`)}
                                            />
                                        );
                                    })}
                                </SimpleGrid>
                                {selectedAdvisor && (
                                    <Details
                                        title={`${selectedAdvisor.name} · ${plural(selectedAdvisor.students.length, "student")}`}
                                    >
                                        <StudentsTable
                                            students={selectedAdvisor.students}
                                            awaitingActionOf={awaitingActionOf}
                                            onOpen={openStudent}
                                            onGo={go}
                                            onSwaps={setSwapsOf}
                                        />
                                    </Details>
                                )}
                            </>
                        )}
                    </Tabs.Panel>
                </Tabs>
            </Box>

            {/* key: a new student starts the pop-up fresh, with no leftover rows or error */}
            <SwapDetailsModal
                key={swapsOf?.id ?? "closed"}
                student={swapsOf}
                onClose={() => setSwapsOf(null)}
            />
        </Stack>
    );
}
