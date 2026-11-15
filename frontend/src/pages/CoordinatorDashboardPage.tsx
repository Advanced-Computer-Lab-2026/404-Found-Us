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
    TextInput,
    Select,
    Progress,
    Pagination,
    ThemeIcon,
    Stack,
    Table,
    Tabs,
    Text,
    UnstyledButton,
} from "@mantine/core";
import { IconChevronRight, IconSearch, IconUsers, IconClock, IconAlertCircle, IconArrowsLeftRight, IconArrowUpRight } from "@tabler/icons-react";
import "./PendingWorkDashboardPage.css";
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

export function CoordinatorDashboardPage() {
    const navigate = useNavigate();
    const [data, setData] = useState<DashboardData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<string | null>("overview");
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState<string | null>("all");
    const [page, setPage] = useState(1);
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
                title="Coordinator dashboard"
                subtitle="An overview of your students, requests, and advising progress"
            />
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

    const filtered = students.filter((student) => {
        const matches = `${student.fullName} ${student.studentId} ${student.assignedAdvisor?.fullName ?? ""} ${student.workflowStatus}`.toLowerCase().includes(search.toLowerCase());
        return matches && (filter === "pending" ? isPending(student) : filter === "blocked" ? Boolean(student.blockingStep) : filter === "requests" ? awaitingActionOf(student).length > 0 : true);
    });
    const pages = Math.max(1, Math.ceil(filtered.length / 8));
    const currentPage = Math.min(page, pages);
    const settled = students.filter((student) => !isPending(student)).length;
    const completion = students.length ? Math.round(settled / students.length * 100) : 0;
    const icons = [IconUsers, IconClock, IconAlertCircle, IconArrowsLeftRight];

    return (
        <Stack gap={16}>
            {header}

            {/* Totals */}
            <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }} spacing={16}>
                {totals.map(({ label, count, color }, index) => {
                    const Icon = icons[index];
                    return <UnstyledButton className="coordinator-stat" key={label} onClick={() => { setFilter(["all", "pending", "blocked", "requests"][index]); setTab("overview"); setPage(1); }}>
                        <Group wrap="nowrap" gap={12}><ThemeIcon size={44} radius="xl" variant="light" color={color}><Icon size={22} /></ThemeIcon><Box><Text fz={28} fw={700}>{count}</Text><Text fz={13} c="dimmed">{label}</Text></Box></Group>
                        <Group justify="space-between" mt={18}><Text fz={11} c="dimmed">{index === 0 ? "Across all student types" : "View students"}</Text><IconArrowUpRight size={16} color="var(--mantine-color-brand-6)" /></Group>
                    </UnstyledButton>;
                })}
            </SimpleGrid>

            <div className="coordinator-workspace">
            {/* The three groupings, one tab each; rows expand in place */}
            <Box className="coordinator-main" bg="white" p={22}>
                <Group justify="space-between" mb={22}>
                    <Box><Group gap={10}><Text fw={700} fz={19}>Student overview</Text><Badge variant="light">{students.length} students</Badge></Group><Text c="dimmed" fz={13} mt={5}>Track progress and keep every student's next step moving.</Text></Box>
                    <Button variant="light" size="sm" rightSection={<IconArrowUpRight size={16} />} onClick={() => navigate("/students")}>Student directory</Button>
                </Group>
                <Tabs
                    value={tab}
                    onChange={(value) => {
                        setTab(value);
                        setOpenRow(null);
                    }}
                    color="brand"
                >
                    <Tabs.List mb={20}>
                        <Tabs.Tab value="overview">Overview</Tabs.Tab>
                        <Tabs.Tab value="type">By student type</Tabs.Tab>
                        <Tabs.Tab value="request">By request type</Tabs.Tab>
                        <Tabs.Tab value="advisor">By Advisor</Tabs.Tab>
                    </Tabs.List>

                    <Tabs.Panel value="overview">
                        <Group mb={20} gap={12}>
                            <TextInput aria-label="Search students" placeholder="Search students, IDs, or advisors" leftSection={<IconSearch size={17} />} value={search} onChange={(event) => { setSearch(event.currentTarget.value); setPage(1); }} style={{ flex: 1, minWidth: 180 }} />
                            <Select aria-label="Filter students" w={180} allowDeselect={false} value={filter} onChange={(value) => { setFilter(value); setPage(1); }} data={[{ value: "all", label: "All students" }, { value: "pending", label: "Pending work" }, { value: "blocked", label: "Blocking steps" }, { value: "requests", label: "Awaiting action" }]} />
                        </Group>
                        {filtered.length ? <StudentsTable students={filtered.slice((currentPage - 1) * 8, currentPage * 8)} awaitingActionOf={awaitingActionOf} onOpen={openStudent} /> : <Center py={60}><Text c="dimmed">No students match your search or filter.</Text></Center>}
                        <Group justify="space-between" mt={20} pt={16} style={{ borderTop: "1px solid var(--mantine-color-gray-1)" }}><Text fz={12} c="dimmed">{filtered.length} students · Page {currentPage} of {pages}</Text><Pagination size="sm" total={pages} value={currentPage} onChange={setPage} /></Group>
                    </Tabs.Panel>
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
            <Stack gap={16} className="coordinator-aside">
                <Box className="coordinator-panel" p={20}>
                    <Group justify="space-between" mb={18}><Text fw={700}>Review queue</Text><Badge variant="light" color="orange">Action needed</Badge></Group>
                    <Text c="dimmed" fz={13}>Requests ready for your attention</Text>
                    {[
                        { label: "Whole-schedule swaps", detail: "Open swap requests", count: openSwaps.length, path: "/swap-requests" },
                        { label: "Slot changes", detail: "Awaiting a decision", count: pendingSlotChanges.length, path: "/slot-change-review" },
                        { label: "Schedule changes", detail: "Drafts returned by students", count: changeRequests.length, path: null },
                    ].map((item) => <UnstyledButton className="coordinator-queue-item" key={item.label} onClick={() => { if (item.path) navigate(item.path); else { setTab("request"); setOpenRow("change-requests"); } }}><Group gap={10} wrap="nowrap"><ThemeIcon size={32} variant="light"><IconArrowsLeftRight size={17} /></ThemeIcon><Box style={{ flex: 1 }}><Text fz={13} fw={600}>{item.label}</Text><Text fz={11} c="dimmed">{item.detail}</Text></Box><Badge variant="light" color={item.count ? "orange" : "gray"}>{item.count}</Badge><IconChevronRight size={14} /></Group></UnstyledButton>)}
                </Box>
                <Box className="coordinator-panel" p={20}>
                    <Text fw={700} mb={5}>Workflow progress</Text><Text c="dimmed" fz={13}>Students with settled workflows</Text>
                    <Group justify="space-between" mt={22} mb={10}><Text fw={700} fz={30} c="brand.7">{completion}%</Text><Text fz={12} c="dimmed">{settled} / {students.length}</Text></Group><Progress value={completion} radius="xl" size={8} />
                    <Group justify="space-between" mt={18}><Text fz={12} c="dimmed">Normal students</Text><Text fw={600} fz={13}>{normal.length}</Text></Group><Group justify="space-between" mt={8}><Text fz={12} c="dimmed">Advising students</Text><Text fw={600} fz={13}>{advising.length}</Text></Group>
                </Box>
                <Box className="coordinator-panel coordinator-advisor-panel" p={20}>
                    <ThemeIcon variant="light" size={40} mb={14}><IconUsers size={21} /></ThemeIcon><Text fw={700}>Keep advising connected</Text><Text fz={13} c="dimmed" mt={6} mb={18}>{advising.filter((student) => !student.assignedAdvisor).length} advising students without an assigned advisor.</Text><Button fullWidth variant="outline" rightSection={<IconArrowUpRight size={16} />} onClick={() => navigate("/advisor-assignments")}>Manage assignments</Button>
                </Box>
            </Stack>
            </div>
        </Stack>
    );
}
