import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    SimpleGrid,
    Stack,
    Table,
    Tabs,
    Text,
    UnstyledButton,
} from "@mantine/core";
import { IconArrowLeft, IconChevronRight } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import { getStudents, type StudentDirectoryEntry } from "../api/students.ts";
import {
    SLOT_CHANGE_STATUS_BADGES,
    formatSlot,
    getSlotChangeRequests,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { getSwapRequests, type StaffSwapRequest } from "../api/swaps.ts";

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

function statusColor(status: string): string {
    if (SETTLED_STATUSES.has(status)) return "green";
    if (status === "Not Started") return "gray";
    if (status === "Reopened") return "red";
    return "orange";
}

interface DashboardData {
    students: StudentDirectoryEntry[];
    slotChanges: StaffSlotChangeRequest[];
    swaps: StaffSwapRequest[];
}

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function formatDate(iso: string | null | undefined): string {
    return iso ? new Date(iso).toLocaleDateString() : "-";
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
                    <Text fz={13} fw={500} truncate>
                        {props.label}
                    </Text>
                    <Text fz={12} c="dimmed" truncate>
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
        <Box mt={12} p={12} style={{ borderRadius: 12, border: "1px solid var(--mantine-color-gray-2)" }}>
            <Text fz={12} fw={600} c="dimmed" tt="uppercase" lts={0.5} mb={6}>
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
}: {
    students: StudentDirectoryEntry[];
    awaitingActionOf: (student: StudentDirectoryEntry) => string[];
    onOpen: (studentId: string | null | undefined) => void;
}) {
    return (
        <Table.ScrollContainer minWidth={720}>
            <Table verticalSpacing={6} fz={13} highlightOnHover>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>Student</Table.Th>
                        <Table.Th>Type</Table.Th>
                        <Table.Th>Advisor</Table.Th>
                        <Table.Th>Workflow status</Table.Th>
                        <Table.Th>Blocking step</Table.Th>
                        <Table.Th>Awaiting action</Table.Th>
                        <Table.Th>Last update</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {students.map((student) => {
                        const awaiting = awaitingActionOf(student);
                        return (
                            <Table.Tr
                                key={student.id}
                                style={{ cursor: "pointer" }}
                                onClick={() => onOpen(student.studentId)}
                            >
                                <Table.Td>
                                    <Text fz={13} fw={500}>
                                        {student.fullName}
                                    </Text>
                                    <Text fz={11} c="dimmed">
                                        {student.studentId}
                                    </Text>
                                </Table.Td>
                                <Table.Td>{student.studentType}</Table.Td>
                                <Table.Td>{student.assignedAdvisor?.fullName ?? "-"}</Table.Td>
                                <Table.Td>
                                    <Badge variant="light" size="sm" color={statusColor(student.workflowStatus)}>
                                        {student.workflowStatus}
                                    </Badge>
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
                            </Table.Tr>
                        );
                    })}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );
}

function SlotChangesTable({
    requests,
    onOpen,
}: {
    requests: StaffSlotChangeRequest[];
    onOpen: (studentId: string | null | undefined) => void;
}) {
    return (
        <Table.ScrollContainer minWidth={720}>
            <Table verticalSpacing={6} fz={13} highlightOnHover>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>Student</Table.Th>
                        <Table.Th>Advisor</Table.Th>
                        <Table.Th>Course</Table.Th>
                        <Table.Th>Current slot</Table.Th>
                        <Table.Th>Status</Table.Th>
                        <Table.Th>Submitted</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {requests.map((request) => {
                        const badge = SLOT_CHANGE_STATUS_BADGES[request.status];
                        return (
                            <Table.Tr
                                key={request.id}
                                style={{ cursor: "pointer" }}
                                onClick={() => onOpen(request.student?.studentId)}
                            >
                                <Table.Td>
                                    <Text fz={13} fw={500}>
                                        {request.student?.fullName ?? "Unknown student"}
                                    </Text>
                                    <Text fz={11} c="dimmed">
                                        {request.student?.studentId ?? "-"}
                                    </Text>
                                </Table.Td>
                                <Table.Td>{request.advisor?.fullName ?? "-"}</Table.Td>
                                <Table.Td>
                                    <Text fz={13} fw={500}>
                                        {request.courseCode} {request.sessionType}
                                    </Text>
                                    <Text fz={11} c="dimmed">
                                        {request.courseName}
                                    </Text>
                                </Table.Td>
                                <Table.Td>{formatSlot(request.currentSlot)}</Table.Td>
                                <Table.Td>
                                    <Badge variant="light" size="sm" color={badge.color}>
                                        {badge.label}
                                    </Badge>
                                </Table.Td>
                                <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                    {formatDate(request.createdAt)}
                                </Table.Td>
                            </Table.Tr>
                        );
                    })}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );
}

function SwapsTable({
    requests,
    onOpen,
}: {
    requests: StaffSwapRequest[];
    onOpen: (studentId: string | null | undefined) => void;
}) {
    return (
        <Table.ScrollContainer minWidth={560}>
            <Table verticalSpacing={6} fz={13} highlightOnHover>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>Student</Table.Th>
                        <Table.Th>From group</Table.Th>
                        <Table.Th>To group</Table.Th>
                        <Table.Th>Courses</Table.Th>
                        <Table.Th>Submitted</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {requests.map((request) => (
                        <Table.Tr
                            key={request.id}
                            style={{ cursor: "pointer" }}
                            onClick={() => onOpen(request.student?.studentId)}
                        >
                            <Table.Td>
                                <Text fz={13} fw={500}>
                                    {request.student?.fullName ?? "Unknown student"}
                                </Text>
                                <Text fz={11} c="dimmed">
                                    {request.student?.studentId ?? "-"}
                                </Text>
                            </Table.Td>
                            <Table.Td>{request.fromGroup || "-"}</Table.Td>
                            <Table.Td fw={500}>{request.toGroup}</Table.Td>
                            <Table.Td c="dimmed">{plural(request.courseCodes.length, "course")}</Table.Td>
                            <Table.Td c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                {formatDate(request.createdAt)}
                            </Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );
}

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

export function PendingWorkDashboardPage() {
    const navigate = useNavigate();
    const [data, setData] = useState<DashboardData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<string | null>("type");
    // Which row is expanded; one at a time keeps the page short.
    const [openRow, setOpenRow] = useState<string | null>(null);

    useEffect(() => {
        Promise.all([getStudents(), getSlotChangeRequests(), getSwapRequests()])
            .then(([students, slotChanges, swaps]) =>
                setData({ students, slotChanges: slotChanges.requests, swaps: swaps.requests }),
            )
            .catch((err) => setError(errorMessage(err)));
    }, []);

    const header = (
        <>
            <AppHeader
                title="Pending work"
                subtitle="Workflow statuses and requests awaiting action, by student type, request type and Advisor"
            />
            <Button
                variant="subtle"
                color="gray"
                leftSection={<IconArrowLeft size={16} />}
                w="fit-content"
                onClick={() => navigate(-1)}
            >
                Back
            </Button>
        </>
    );

    if (error) {
        return (
            <Stack gap={24}>
                {header}
                <Alert color="red">{error}</Alert>
            </Stack>
        );
    }

    if (!data) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                {header}
                <Center style={{ flex: 1 }}>
                    <Loader color="brand" />
                </Center>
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
    const toggle = (key: string) => setOpenRow((current) => (current === key ? null : key));

    // A grid of status cards for one student type, with the selected status's
    // students shown right under the grid.
    const statusGrid = (keyPrefix: string, title: string, list: StudentDirectoryEntry[], statuses: string[]) => {
        const selected = statuses.find((status) => openRow === `${keyPrefix}:${status}`);
        const selectedStudents = selected ? list.filter((s) => s.workflowStatus === selected) : [];
        return (
            <Box>
                <Text fz={12} fw={600} c="dimmed" tt="uppercase" lts={0.5} mb={6}>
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
            table: <SwapsTable requests={openSwaps} onOpen={openStudent} />,
        },
        {
            key: "slots-pending",
            label: "Slot changes · pending",
            detail: `${plural(pendingSlotChanges.length, "request")} awaiting a decision`,
            count: pendingSlotChanges.length,
            color: "orange",
            table: <SlotChangesTable requests={pendingSlotChanges} onOpen={openStudent} />,
        },
        {
            key: "slots-resolved",
            label: "Slot changes · resolved",
            detail: `${plural(resolvedSlotChanges.length, "request")} approved, rejected or withdrawn`,
            count: resolvedSlotChanges.length,
            color: "green",
            table: <SlotChangesTable requests={resolvedSlotChanges} onOpen={openStudent} />,
        },
        {
            key: "change-requests",
            label: "Schedule change requests",
            detail: `${plural(changeRequests.length, "advising student")} sent a draft back`,
            count: changeRequests.length,
            color: "orange",
            table: <StudentsTable students={changeRequests} awaitingActionOf={awaitingActionOf} onOpen={openStudent} />,
        },
    ];
    const selectedRequest = requestCards.find((card) => card.key === openRow);

    const selectedAdvisor = advisorGroups.find((group) => openRow === `advisor:${group.id ?? "none"}`);

    return (
        <Stack gap={16}>
            {header}

            {/* Totals */}
            <SimpleGrid cols={{ base: 2, md: 4 }} spacing={12}>
                {totals.map(({ label, count, color }) => (
                    <Box key={label} bg="white" py={16} px={12} ta="center" style={{ borderRadius: 20 }}>
                        <Text fz={26} fw={600} c={color} lh={1.1}>
                            {count}
                        </Text>
                        <Text fz={12} c="dimmed" mt={4}>
                            {label}
                        </Text>
                    </Box>
                ))}
            </SimpleGrid>

            {/* The three groupings, one tab each; rows expand in place */}
            <Box className="coordinator-surface" bg="white" px={20} py={16} style={{ borderRadius: 24 }}>
                <Tabs
                    value={tab}
                    onChange={(value) => {
                        setTab(value);
                        setOpenRow(null);
                    }}
                    color="brand"
                >
                    <Tabs.List mb={8}>
                        <Tabs.Tab value="type">By student type</Tabs.Tab>
                        <Tabs.Tab value="request">By request type</Tabs.Tab>
                        <Tabs.Tab value="advisor">By Advisor</Tabs.Tab>
                    </Tabs.List>

                    <Tabs.Panel value="type">
                        <Stack gap={16}>
                            {statusGrid("normal", "Normal students", normal, NORMAL_STATUSES)}
                            {statusGrid("advising", "Advising students", advising, ADVISING_STATUSES)}
                        </Stack>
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
                    </Tabs.Panel>

                    <Tabs.Panel value="advisor">
                        {advisorGroups.length === 0 ? (
                            <Text c="dimmed" fz={14}>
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
                                        />
                                    </Details>
                                )}
                            </>
                        )}
                    </Tabs.Panel>
                </Tabs>
            </Box>
        </Stack>
    );
}
