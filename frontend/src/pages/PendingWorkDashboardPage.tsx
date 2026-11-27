import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Alert,
    Box,
    Button,
    Group,
    Modal,
    Select,
    Stack,
    Text,
    Tooltip,
} from "@mantine/core";
import { IconEye } from "@tabler/icons-react";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import { AppHeader } from "../components/AppHeader.tsx";
import { getStudents, type StudentDirectoryEntry } from "../api/students.ts";
import { getSlotChangeRequests, type StaffSlotChangeRequest } from "../api/slotChanges.ts";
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
import { getExtraHoursRequests, type CoordinatorExtraHoursRequest } from "../api/extraHours.ts";
import { fetchRemovalRequests, type RemovalRequestRow } from "../api/removalRequests.ts";
import { getSubmittedGraduationPlans, type SubmittedPlanSummary } from "../api/graduationPlans.ts";
import { listExitExamRequests, type ExitExamRequest } from "../api/exitExams.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDate } from "../utils/format.ts";
import { LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { Paged } from "../components/ui/Paged.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";

/*
 * Req 122: the Coordinator's pending-work dashboard. It reads the existing
 * student, slot-change and swap APIs (no backend change). Every student is one
 * row, in every workflow status; the Request, Student type and Advisor filters
 * pick the same groups the dashboard builds (request type, student type, Advisor).
 */

// Req 6: every workflow status, in workflow order (used to sort the status column).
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
const STATUS_ORDER = [...NORMAL_STATUSES, ...ADVISING_STATUSES];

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

// The other request types awaiting a decision. Each loads on its own, so one list
// that fails (or that this role may not see) leaves the rest of the dashboard working.
interface OtherRequests {
    extraHours: CoordinatorExtraHoursRequest[];
    removals: RemovalRequestRow[];
    plans: SubmittedPlanSummary[];
    exitExams: ExitExamRequest[];
}

/** The student number of an extra-hours request; the student may come unpopulated. */
function extraHoursStudentId(request: CoordinatorExtraHoursRequest): string | undefined {
    return typeof request.student === "string" ? undefined : request.student.student?.studentId;
}

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** A dimmed "-" for an empty cell. */
function Empty() {
    return (
        <Text fz="sm" c="dimmed">
            -
        </Text>
    );
}

// The filters, kept in the URL like the other lists; "" means all.
const DEFAULT_FILTERS = { search: "", request: "", type: "", advisor: "" };

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

export function PendingWorkDashboardPage() {
    const navigate = useNavigate();
    const [data, setData] = useState<DashboardData | null>(null);
    const [schedules, setSchedules] = useState<AdvisingScheduleListResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [others, setOthers] = useState<OtherRequests | null>(null);
    // The same request types once decided or closed (Req 122: open and completed).
    const [resolved, setResolved] = useState<OtherRequests | null>(null);
    const [othersFailed, setOthersFailed] = useState<string[]>([]);
    // The normal student whose swap details are shown in the pop-up.
    const [swapsOf, setSwapsOf] = useState<StudentDirectoryEntry | null>(null);
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);

    useEffect(() => {
        let cancelled = false;

        Promise.all([getStudents(), getSlotChangeRequests(), getSwapRequests("all")])
            .then(([students, slotChanges, swaps]) => {
                if (cancelled) return;
                setData({ students, slotChanges: slotChanges.requests, swaps: swaps.requests });
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        // Requests in every status, split into awaiting a decision and resolved; a list
        // that fails is named above the table.
        const failed: string[] = [];
        const soft = <T,>(load: Promise<T>, name: string, empty: T) =>
            load.catch(() => {
                failed.push(name);
                return empty;
            });
        Promise.all([
            soft(getExtraHoursRequests().then((r) => r.requests), "extra hours", []),
            soft(fetchRemovalRequests(), "course removals", []),
            soft(getSubmittedGraduationPlans(), "graduation plans", []),
            soft(listExitExamRequests().then((r) => r.items), "exit exams", []),
        ]).then(([extraHours, removals, plans, exitExams]) => {
            if (cancelled) return;
            setOthers({
                extraHours: extraHours.filter((r) => r.status === "Pending"),
                removals: removals.filter((r) => r.status === "Pending"),
                plans: plans.filter((p) => p.status === "submitted"),
                exitExams: exitExams.filter((r) => r.status === "pending"),
            });
            setResolved({
                extraHours: extraHours.filter((r) => r.status !== "Pending"),
                removals: removals.filter((r) => r.status !== "Pending"),
                plans: plans.filter((p) => p.status === "accepted"),
                exitExams: exitExams.filter((r) => r.status !== "pending"),
            });
            setOthersFailed(failed);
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

    const { students, slotChanges, swaps } = data ?? { students: [], slotChanges: [], swaps: [] };
    const normal = students.filter((s) => s.studentType === "Normal");
    const advising = students.filter((s) => s.studentType === "Advising");

    // Requests awaiting action, looked up by student ID.
    const pendingSlotChanges = slotChanges.filter((r) => r.status === "pending");
    const resolvedSlotChanges = slotChanges.filter((r) => r.status !== "pending");
    const openSwaps = swaps.filter((r) => r.status === "Open");
    const closedSwaps = swaps.filter((r) => r.status !== "Open");
    const slotChangeCount = new Map<string, number>();
    for (const request of pendingSlotChanges) {
        const id = request.student?.studentId;
        if (id) slotChangeCount.set(id, (slotChangeCount.get(id) ?? 0) + 1);
    }
    const openSwapIds = new Set(openSwaps.map((r) => r.student?.studentId));
    const changeRequests = advising.filter((s) => s.workflowStatus === "Change Request Pending");
    // The students behind each of the other pending request types.
    const extraHoursIds = new Set(others?.extraHours.map(extraHoursStudentId).filter(Boolean));
    const removalIds = new Set(others?.removals.map((r) => r.studentId).filter(Boolean));
    const planIds = new Set(others?.plans.map((p) => p.student?.studentId).filter(Boolean));
    const exitExamIds = new Set(others?.exitExams.map((r) => r.student.studentId));
    // The page that answers a student's oldest kind of waiting request, opened straight
    // to the request where it has its own page.
    function requestActionOf(studentId: string): { label: string; to: string } | undefined {
        const exam = others?.exitExams.find((r) => r.student.studentId === studentId);
        if (exam) {
            return {
                label: "Review exit exam",
                to: `/exit-exam-requests/${encodeURIComponent(exam.id)}`,
            };
        }
        const plan = others?.plans.find((p) => p.student?.studentId === studentId);
        if (plan) {
            return {
                label: "Review graduation plan",
                to: `/graduation-plans/submitted/${encodeURIComponent(plan.id)}`,
            };
        }
        const hours = others?.extraHours.find((r) => extraHoursStudentId(r) === studentId);
        if (hours) {
            return {
                label: "Review extra hours",
                to: `/extra-hours-requests/${encodeURIComponent(hours._id)}`,
            };
        }
        if (removalIds.has(studentId)) {
            return { label: "Review removal", to: removalsOfStudent(studentId) };
        }
        return undefined;
    }
    function awaitingActionOf(student: StudentDirectoryEntry): string[] {
        const labels: string[] = [];
        if (openSwapIds.has(student.studentId)) labels.push("Whole-schedule swap");
        const slots = slotChangeCount.get(student.studentId) ?? 0;
        if (slots > 0) labels.push(plural(slots, "slot change"));
        if (student.workflowStatus === "Change Request Pending") labels.push("Change request");
        if (extraHoursIds.has(student.studentId)) labels.push("Extra hours");
        if (removalIds.has(student.studentId)) labels.push("Course removal");
        if (planIds.has(student.studentId)) labels.push("Graduation plan");
        if (exitExamIds.has(student.studentId)) labels.push("Exit exam");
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

    const openStudent = (studentId: string | null | undefined) => {
        if (studentId) navigate(`/students/${encodeURIComponent(studentId)}`);
    };
    const go = (to: string) => navigate(to);
    const hasSlotChange = (studentId: string) => slotChangeCount.has(studentId);

    // The request types and the students behind each one.
    const idsOf = (requests: { student?: { studentId?: string | null } | null }[]) =>
        new Set(requests.map((r) => r.student?.studentId).filter(Boolean));
    // Each type has an awaiting option and, where requests get decided, a resolved one.
    const requestGroups = [
        { type: "Whole-schedule swaps", key: "swaps", label: "Open", ids: idsOf(openSwaps) },
        {
            type: "Whole-schedule swaps",
            key: "swaps-closed",
            label: "Completed, withdrawn or expired",
            ids: idsOf(closedSwaps),
        },
        { type: "Slot changes", key: "slots-pending", label: "Pending", ids: idsOf(pendingSlotChanges) },
        {
            type: "Slot changes",
            key: "slots-resolved",
            label: "Resolved",
            ids: idsOf(resolvedSlotChanges),
        },
        {
            type: "Schedule change requests",
            key: "change-requests",
            label: "Pending",
            ids: new Set(changeRequests.map((s) => s.studentId)),
        },
        { type: "Extra hours", key: "extra-hours", label: "Pending", ids: extraHoursIds },
        {
            type: "Extra hours",
            key: "extra-hours-resolved",
            label: "Approved, rejected, withdrawn or cancelled",
            ids: new Set(resolved?.extraHours.map(extraHoursStudentId).filter(Boolean)),
        },
        { type: "Course removals", key: "removals", label: "Pending", ids: removalIds },
        {
            type: "Course removals",
            key: "removals-resolved",
            label: "Approved or rejected",
            ids: new Set(resolved?.removals.map((r) => r.studentId).filter(Boolean)),
        },
        { type: "Graduation plans", key: "plans", label: "Submitted", ids: planIds },
        {
            type: "Graduation plans",
            key: "plans-accepted",
            label: "Accepted",
            ids: new Set(resolved?.plans.map((p) => p.student?.studentId).filter(Boolean)),
        },
        { type: "Exit exams", key: "exit-exams", label: "Pending", ids: exitExamIds },
        {
            type: "Exit exams",
            key: "exit-exams-resolved",
            label: "Approved, rejected or withdrawn",
            ids: new Set(resolved?.exitExams.map((r) => r.student.studentId)),
        },
    ];
    // Grouped under each request type in the dropdown; the type is part of the label so
    // that typing it in the search finds its options.
    const requestOptions = [...new Set(requestGroups.map((group) => group.type))].map((type) => ({
        group: type,
        items: requestGroups
            .filter((group) => group.type === type)
            .map((group) => ({ value: group.key, label: `${type} · ${group.label.toLowerCase()}` })),
    }));

    // The filters pick from the groups above; with none set, every student shows.
    const search = applied.search.trim().toLowerCase();
    const requestGroup = requestGroups.find((group) => group.key === applied.request);
    const advisorGroup = advisorGroups.find(
        (group) => (group.id ?? "none") === applied.advisor,
    );
    const shown = students.filter(
        (student) =>
            (!search ||
                [student.fullName, student.studentId, student.email].some((value) =>
                    value.toLowerCase().includes(search),
                )) &&
            (!applied.type || student.studentType === applied.type) &&
            (!applied.advisor || Boolean(advisorGroup?.students.includes(student))) &&
            (!applied.request || Boolean(requestGroup?.ids.has(student.studentId))),
    );

    return (
        <Stack gap={24}>
            <AppHeader
                title="Pending work"
                subtitle="Workflow statuses and requests awaiting action, by student type, request type and Advisor"
            />

            {othersFailed.length > 0 && (
                <Alert color="orange">
                    Could not load {othersFailed.join(", ")}, so those requests are missing from
                    the list. Reload the page to try again.
                </Alert>
            )}

            <FilterBar
                search={filters.search}
                onSearch={(value) => setFilters({ search: value })}
                searchPlaceholder="Student ID, name or GUC email"
                filterCount={filterCount}
                active={active}
                onClear={clear}
            >
                <Select
                    label="Request"
                    placeholder="All requests"
                    data={requestOptions}
                    value={filters.request || null}
                    onChange={(request) => setFilters({ request })}
                    searchable
                    clearable
                />
                <Select
                    label="Student type"
                    placeholder="All students"
                    data={[
                        { value: "Normal", label: `Normal students (${normal.length})` },
                        { value: "Advising", label: `Advising students (${advising.length})` },
                    ]}
                    value={filters.type || null}
                    onChange={(type) => setFilters({ type })}
                    searchable
                    clearable
                />
                <Select
                    label="Advisor"
                    placeholder="All advisors"
                    data={advisorGroups.map((group) => ({
                        value: group.id ?? "none",
                        label: group.name,
                    }))}
                    value={filters.advisor || null}
                    onChange={(advisor) => setFilters({ advisor })}
                    searchable
                    clearable
                />
            </FilterBar>

            <DataTable<StudentDirectoryEntry>
                rows={data ? shown : null}
                rowKey={(student) => student.id}
                error={error}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={1120}
                onRowClick={(student) => openStudent(student.studentId)}
                rowLabel={(student) => `Open ${student.fullName}'s details`}
                empty={
                    active
                        ? {
                              title: "No students match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No students yet" }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        align: "left",
                        sort: (student) => student.fullName,
                        render: (student) => (
                            <PersonCell name={student.fullName} detail={student.studentId} />
                        ),
                    },
                    {
                        key: "type",
                        header: "Type",
                        nowrap: true,
                        sort: (student) => student.studentType,
                        render: (student) => student.studentType,
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        align: "left",
                        sort: (student) => student.assignedAdvisor?.fullName,
                        render: (student) => student.assignedAdvisor?.fullName ?? <Empty />,
                    },
                    {
                        key: "status",
                        header: "Workflow status",
                        align: "center",
                        sort: (student) => STATUS_ORDER.indexOf(student.workflowStatus),
                        render: (student) => (
                            <StatusBadge status={student.workflowStatus} miw="max-content" />
                        ),
                    },
                    {
                        key: "blocking",
                        header: "Blocking step",
                        align: "left",
                        render: (student) => student.blockingStep ?? <Empty />,
                    },
                    {
                        key: "awaiting",
                        header: "Awaiting action",
                        align: "left",
                        render: (student) => {
                            const awaiting = awaitingActionOf(student);
                            return awaiting.length ? awaiting.join(", ") : <Empty />;
                        },
                    },
                    {
                        key: "updated",
                        header: "Last update",
                        nowrap: true,
                        sort: (student) => student.lastUpdated,
                        render: (student) => (
                            <Text fz="sm" c="dimmed">
                                {formatDate(student.lastUpdated)}
                            </Text>
                        ),
                    },
                    {
                        key: "action",
                        header: "Quick action",
                        align: "center",
                        render: (student) => {
                            // const action = studentAction(
                            //     student,
                            //     hasSlotChange(student.studentId),
                            // );
                            const byStatus = studentAction(
                                student,
                                hasSlotChange(student.studentId),
                            );
                            // A pending request the status does not show (an exit exam on a
                            // Processed student, say) gets the button, unless the status
                            // already points at something to review.
                            const pendingRequest = requestActionOf(student.studentId);
                            const action: ReturnType<typeof studentAction> =
                                pendingRequest && !byStatus.label.startsWith("Review")
                                    ? pendingRequest
                                    : byStatus;
                            const row = action.draft
                                ? schedules?.students.find(
                                      (item) => item.studentId === student.studentId,
                                  )
                                : undefined;
                            return schedules && row ? (
                                // The row opens the student; the button the draft.
                                <Box onClick={(event) => event.stopPropagation()}>
                                    <AdvisingScheduleAction
                                        inList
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
                                        if (action.swapsOf) setSwapsOf(action.swapsOf);
                                        else if (action.to) go(action.to);
                                    }}
                                />
                            );
                        },
                    },
                ]}
            />

            {/* key: a new student starts the pop-up fresh, with no leftover rows or error */}
            <SwapDetailsModal
                key={swapsOf?.id ?? "closed"}
                student={swapsOf}
                onClose={() => setSwapsOf(null)}
            />
        </Stack>
    );
}
