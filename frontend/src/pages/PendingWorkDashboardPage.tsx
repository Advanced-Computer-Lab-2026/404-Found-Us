import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Modal,
    SimpleGrid,
    Stack,
    Table,
    Tabs,
    Text,
    Tooltip,
    UnstyledButton,
} from "@mantine/core";
import { IconChevronRight, IconEye } from "@tabler/icons-react";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import { AppHeader } from "../components/AppHeader.tsx";
import { getStudents, type StudentDirectoryEntry } from "../api/students.ts";
import {
    formatSlot,
    getSlotChangeRequests,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import {
    listAdvisingScheduleStudents,
    type AdvisingScheduleListResponse,
} from "../api/advisingSchedules.ts";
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
 * with the first available group selected by default. One group stays open at a time.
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

/** A list already filtered to one student. */
function listOf(path: string, filter: string, studentId: string, more = ""): string {
    return `${path}?${filter}=${encodeURIComponent(studentId)}${more}`;
}

const swapsOfStudent = (id: string) => listOf("/swap-requests", "search", id);
const slotChangesOfStudent = (id: string) =>
    listOf("/slot-change-review", "search", id, "&status=pending");
const extraHoursOfStudent = (id: string) => listOf("/extra-hours-requests", "studentId", id);
const removalsOfStudent = (id: string) => listOf("/removal-requests", "search", id);

// Statuses whose schedule is still being built: the button creates or continues the draft.
const DRAFT_STATUSES = new Set(["Not Started", "Draft", "Reopened"]);

// Req 122: the quick action for a student row, where the coordinator views or resolves it.
// It links to a page (`to`), opens the swap-details pop-up (`swapsOf`) or the draft (`draft`).
function studentAction(
    student: StudentDirectoryEntry,
    hasSlotChange: boolean,
): { label: string; to?: string; swapsOf?: StudentDirectoryEntry; draft?: boolean } {
    const { studentId, workflowStatus } = student;
    const schedule = listOf("/schedule", "student", studentId);

    if (student.studentType === "Advising") {
        if (workflowStatus === "Processed")
            return { label: "View processed schedule", to: schedule };
        if (workflowStatus === "Change Request Pending") {
            return { label: "Review change request", to: schedule };
        }
        if (workflowStatus === "Pending Approval") {
            const blocking = student.blockingStep?.toLowerCase() ?? "";
            if (hasSlotChange || blocking.includes("slot change")) {
                return { label: "Review slot change", to: slotChangesOfStudent(studentId) };
            }
            if (blocking.includes("removal")) {
                return { label: "Review removal", to: removalsOfStudent(studentId) };
            }
            if (blocking.includes("extra hours")) {
                return { label: "Review extra hours", to: extraHoursOfStudent(studentId) };
            }
        }
        if (
            workflowStatus === "Awaiting Payment Choice" ||
            workflowStatus === "Deferred to Next Installment"
        ) {
            return { label: "View extra hours", to: extraHoursOfStudent(studentId) };
        }
        if (DRAFT_STATUSES.has(workflowStatus)) {
            return {
                label: "View student",
                to: `/students/${encodeURIComponent(studentId)}`,
                draft: true,
            };
        }
        return { label: "Open schedule", to: schedule };
    }
    if (workflowStatus === "Schedule Assigned") return { label: "View schedule", to: schedule };
    if (workflowStatus === "Swap Request Open") {
        return { label: "Review swap", to: swapsOfStudent(studentId) };
    }
    if (SWAP_DETAIL_STATUSES.has(workflowStatus)) {
        return { label: "View swap details", swapsOf: student };
    }
    return { label: "View student", to: `/students/${encodeURIComponent(studentId)}` };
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
            {!requests && !error && <LoadingState variant="list" />}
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
                                    style={{
                                        borderRadius: 12,
                                        border: "1px solid var(--mantine-color-gray-2)",
                                    }}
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
                                        {request.desiredGroups.length
                                            ? request.desiredGroups.join(", ")
                                            : "-"}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        {plural(request.courseCodes.length, "course")}:{" "}
                                        {request.courseCodes.join(", ")}
                                    </Text>
                                    {request.otherStudent && (
                                        <Text fz="xs">
                                            {request.role === "Requested the swap"
                                                ? "Completed by"
                                                : "Requested by"}{" "}
                                            {request.otherStudent.fullName}
                                            {request.otherStudent.studentId
                                                ? ` (${request.otherStudent.studentId})`
                                                : ""}
                                        </Text>
                                    )}
                                    <Text fz="xs" c="dimmed" mt={4}>
                                        Submitted {formatDate(request.createdAt)}
                                        {request.completedAt
                                            ? ` · Completed ${formatDate(request.completedAt)}`
                                            : ""}
                                        {request.withdrawnAt
                                            ? ` · Withdrawn ${formatDate(request.withdrawnAt)}`
                                            : ""}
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
    // Opening a schedule is an eye, the same as on the advising-students list.
    if (label === "View schedule" || label === "Open schedule") {
        return (
            <Tooltip label={label} withArrow>
                <ActionIcon
                    variant="subtle"
                    aria-label={label}
                    onClick={(event) => {
                        event.stopPropagation();
                        onClick();
                    }}
                >
                    <IconEye size={18} />
                </ActionIcon>
            </Tooltip>
        );
    }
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

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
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
    disabled?: boolean;
    onToggle: () => void;
}) {
    const empty = props.disabled ?? props.count === 0;
    return (
        <UnstyledButton
            onClick={props.onToggle}
            disabled={empty}
            px={12}
            py={10}
            style={{
                borderRadius: 12,
                border: `1px solid ${props.selected ? "var(--mantine-color-brand-5)" : "var(--mantine-color-gray-2)"}`,
                background: props.selected ? "var(--mantine-color-brand-0)" : "var(--app-surface)",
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

/** The details block under a card grid: a title line plus the table. */
function Details({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Box mt={20}>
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
    hasSlotChange,
    schedules,
    onOpen,
    onGo,
    onSwaps,
}: {
    students: StudentDirectoryEntry[];
    awaitingActionOf: (student: StudentDirectoryEntry) => string[];
    hasSlotChange: (studentId: string) => boolean;
    /** This term's schedules; without them a draft opens from the student's page. */
    schedules: AdvisingScheduleListResponse | null;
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
                                const action = studentAction(
                                    student,
                                    hasSlotChange(student.studentId),
                                );
                                const row = action.draft
                                    ? schedules?.students.find(
                                          (item) => item.studentId === student.studentId,
                                      )
                                    : undefined;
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
                                        <Table.Td style={{ whiteSpace: "nowrap" }}>
                                            {student.studentType}
                                        </Table.Td>
                                        <Table.Td>
                                            {student.assignedAdvisor?.fullName ?? "-"}
                                        </Table.Td>
                                        <Table.Td>
                                            <StatusBadge
                                                status={student.workflowStatus}
                                                miw="max-content"
                                            />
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
                                            {schedules && row ? (
                                                // The row opens the student; the button the draft.
                                                <Box onClick={(event) => event.stopPropagation()}>
                                                    <AdvisingScheduleAction
                                                        inList
                                                        iconOnly
                                                        studentId={student.studentId}
                                                        known={{
                                                            termId: schedules.term.id,
                                                            schedule: row.schedule,
                                                        }}
                                                    />
                                                </Box>
                                            ) : (
                                                <ActionButton
                                                    label={action.label}
                                                    onClick={() => {
                                                        if (action.swapsOf) onSwaps(action.swapsOf);
                                                        else if (action.to) onGo(action.to);
                                                    }}
                                                />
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
                                                    onClick={() =>
                                                        onGo(
                                                            request.student?.studentId
                                                                ? slotChangesOfStudent(
                                                                      request.student.studentId,
                                                                  )
                                                                : "/slot-change-review",
                                                        )
                                                    }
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
                                    <Table.Td c="dimmed">
                                        {plural(request.courseCodes.length, "course")}
                                    </Table.Td>
                                    <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                        {formatDate(request.createdAt)}
                                    </Table.Td>
                                    <Table.Td>
                                        <ActionButton
                                            label="Review swap"
                                            onClick={() =>
                                                onGo(
                                                    request.student?.studentId
                                                        ? swapsOfStudent(request.student.studentId)
                                                        : "/swap-requests",
                                                )
                                            }
                                        />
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
    const [schedules, setSchedules] = useState<AdvisingScheduleListResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<string | null>("type");
    // The Normal / Advising sub-tab inside "By student type".
    const [typeTab, setTypeTab] = useState<string | null>("normal");
    // Which row is expanded; one at a time keeps the page short.
    const [openRow, setOpenRow] = useState<string | null>(null);
    // The normal student whose swap details are shown in the pop-up.
    const [swapsOf, setSwapsOf] = useState<StudentDirectoryEntry | null>(null);

    useEffect(() => {
        let cancelled = false;

        Promise.all([getStudents(), getSlotChangeRequests(), getSwapRequests()])
            .then(([students, slotChanges, swaps]) => {
                if (cancelled) return;
                setData({ students, slotChanges: slotChanges.requests, swaps: swaps.requests });
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        // Only for the draft buttons: with no active term there are no drafts to open.
        listAdvisingScheduleStudents()
            .then((result) => {
                if (!cancelled) setSchedules(result);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, []);

    const header = (
        <AppHeader
            title="Pending work"
            subtitle="Workflow statuses and requests awaiting action, by student type, request type and Advisor"
        />
    );

    if (error) {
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
    function awaitingActionOf(student: StudentDirectoryEntry): string[] {
        const labels: string[] = [];
        if (openSwapIds.has(student.studentId)) labels.push("Whole-schedule swap");
        const slots = slotChangeCount.get(student.studentId) ?? 0;
        if (slots > 0) labels.push(plural(slots, "slot change"));
        if (student.workflowStatus === "Change Request Pending") labels.push("Change request");
        return labels;
    }

    // By Advisor: each advisor with assigned advising students, plus "No advisor".
    const byAdvisor = new Map<
        string,
        { id: string | null; name: string; students: StudentDirectoryEntry[] }
    >();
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
        {
            label: "With a blocking step",
            count: students.filter((s) => s.blockingStep).length,
            color: "red",
        },
        {
            label: "With requests awaiting action",
            count: students.filter((s) => awaitingActionOf(s).length > 0).length,
            color: "orange",
        },
    ];

    const openStudent = (studentId: string | null | undefined) => {
        if (studentId) navigate(`/students/${encodeURIComponent(studentId)}`);
    };
    const go = (to: string) => navigate(to);
    const hasSlotChange = (studentId: string) => slotChangeCount.has(studentId);
    const toggle = (key: string) => setOpenRow(key);

    // A grid of status cards for one student type, with the selected status's
    // students shown right under the grid.
    const statusGrid = (
        keyPrefix: string,
        title: string,
        list: StudentDirectoryEntry[],
        statuses: string[],
    ) => {
        const selected =
            statuses.find((status) => openRow === `${keyPrefix}:${status}`) ??
            statuses.find((status) => list.some((student) => student.workflowStatus === status)) ??
            statuses[0];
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
                                selected={selected === status}
                                onToggle={() => toggle(key)}
                            />
                        );
                    })}
                </SimpleGrid>
                {selected && (
                    <Details
                        title={`${title}: ${selected} · ${plural(selectedStudents.length, "student")}`}
                    >
                        <StudentsTable
                            students={selectedStudents}
                            awaitingActionOf={awaitingActionOf}
                            hasSlotChange={hasSlotChange}
                            schedules={schedules}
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
            table: (
                <SlotChangesTable requests={pendingSlotChanges} onOpen={openStudent} onGo={go} />
            ),
        },
        {
            key: "slots-resolved",
            label: "Slot changes · resolved",
            detail: `${plural(resolvedSlotChanges.length, "request")} approved, rejected or withdrawn`,
            count: resolvedSlotChanges.length,
            color: "green",
            table: (
                <SlotChangesTable requests={resolvedSlotChanges} onOpen={openStudent} onGo={go} />
            ),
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
                    hasSlotChange={hasSlotChange}
                    schedules={schedules}
                    onOpen={openStudent}
                    onGo={go}
                    onSwaps={setSwapsOf}
                />
            ),
        },
    ];
    const selectedRequest =
        requestCards.find((card) => card.key === openRow) ??
        requestCards.find((card) => card.count > 0) ??
        requestCards[0];

    const selectedAdvisor =
        advisorGroups.find((group) => openRow === `advisor:${group.id ?? "none"}`) ??
        advisorGroups[0];

    return (
        <Stack gap={16}>
            {header}

            {/* Totals */}
            <SimpleGrid cols={{ base: 2, md: 4 }} spacing={12}>
                {totals.map(({ label, count, color }) => (
                    <Box
                        key={label}
                        bg="var(--app-surface)"
                        py={16}
                        px={12}
                        ta="center"
                        style={{ borderRadius: 16 }}
                    >
                        <Text fz="xxl" fw={600} c={color} lh={1.1}>
                            {count}
                        </Text>
                        <Text fz="xs" c="dimmed" mt={4}>
                            {label}
                        </Text>
                    </Box>
                ))}
            </SimpleGrid>

            {/* The three groupings, one tab each; rows expand in place */}
            <Tabs
                value={tab}
                onChange={(value) => {
                    setTab(value);
                    setOpenRow(null);
                }}
                color="brand"
            >
                <Tabs.List mb={8}>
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
                            {statusGrid(
                                "advising",
                                "Advising students",
                                advising,
                                ADVISING_STATUSES,
                            )}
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
                                selected={selectedRequest?.key === card.key}
                                onToggle={() => toggle(card.key)}
                            />
                        ))}
                    </SimpleGrid>
                    {selectedRequest && (
                        <Details title={`${selectedRequest.label} · ${selectedRequest.detail}`}>
                            {selectedRequest.table}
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
                                    const parts = [
                                        plural(group.students.length, "student"),
                                        `${pending} pending`,
                                    ];
                                    if (slots > 0) parts.push(plural(slots, "slot change"));
                                    return (
                                        <CountCard
                                            key={group.id ?? "none"}
                                            label={group.name}
                                            count={pending}
                                            unit="pending"
                                            detail={parts.join(" · ")}
                                            color={pending ? "orange" : "green"}
                                            selected={selectedAdvisor === group}
                                            disabled={false}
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
                                        hasSlotChange={hasSlotChange}
                                        schedules={schedules}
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

            {/* key: a new student starts the pop-up fresh, with no leftover rows or error */}
            <SwapDetailsModal
                key={swapsOf?.id ?? "closed"}
                student={swapsOf}
                onClose={() => setSwapsOf(null)}
            />
        </Stack>
    );
}
