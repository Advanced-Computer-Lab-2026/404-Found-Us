import { CoordinatorFilterPanel } from "../components/CoordinatorFilterPanel.tsx";
import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    Textarea,
} from "@mantine/core";
import { IconCheck, IconSearch, IconX } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import {
    REASON_LABELS,
    REMOVAL_STATUS_BADGES,
    decideRemovalRequest,
    fetchRemovalRequests,
    getRemovalRequest,
    type RemovalFilters,
    type RemovalRequestDetails,
    type RemovalRequestRow,
} from "../api/removalRequests.ts";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

const STATUS_OPTIONS = ["Pending", "Approved", "Rejected"].map((s) => ({ value: s, label: s }));

// Req 68: one request opened from the results.
function RemovalRequestDetails({
    id,
    onClose,
    onDecided,
}: {
    id: string;
    onClose: () => void;
    onDecided: () => void;
}) {
    const [request, setRequest] = useState<RemovalRequestDetails | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState("");
    const [sending, setSending] = useState<"approve" | "reject" | null>(null);
    const [decisionError, setDecisionError] = useState<string | null>(null);

    async function decide(decision: "approve" | "reject") {
        setSending(decision);
        setDecisionError(null);
        try {
            await decideRemovalRequest(id, decision, { message: note.trim() || undefined });
            onDecided();
        } catch (err) {
            setDecisionError(errorMessage(err));
        } finally {
            setSending(null);
        }
    }

    useEffect(() => {
        let cancelled = false;
        getRemovalRequest(id)
            .then((result) => {
                if (!cancelled) setRequest(result.request);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [id]);

    const badge = request ? REMOVAL_STATUS_BADGES[request.status] : null;

    return (
        <Modal
            opened
            onClose={onClose}
            title="Mandatory-course removal request"
            radius="lg"
            size="lg"
        >
            {error && <Alert color="red">{error}</Alert>}
            {!request && !error && (
                <Center py={24}>
                    <Loader color="brand" size="sm" />
                </Center>
            )}
            {request && badge && (
                <Stack gap={12}>
                    <Badge variant="light" color={badge.color} w="fit-content">
                        {badge.label}
                    </Badge>
                    <Text>
                        <b>Student:</b> {request.student?.fullName ?? "Student"} (
                        {request.student?.studentId ?? request.student?.email})
                    </Text>
                    <Text>
                        <b>Advisor:</b> {request.advisor?.fullName ?? "-"}
                        {request.advisor?.email ? ` (${request.advisor.email})` : ""}
                    </Text>
                    <Text>
                        <b>Course:</b> {request.course?.code ?? "-"} {request.course?.name ?? ""}
                    </Text>
                    <Text>
                        <b>Reason:</b> {REASON_LABELS[request.reason] ?? request.reason}
                    </Text>
                    <Text>
                        <b>Explanation:</b> {request.explanation ?? request.otherReason ?? "None"}
                    </Text>
                    <Text>
                        <b>Submitted:</b> {new Date(request.submissionDate).toLocaleString()}
                    </Text>
                    {request.status !== "Pending" && (
                        <>
                            <Text>
                                <b>Responded:</b>{" "}
                                {request.respondedAt
                                    ? new Date(request.respondedAt).toLocaleString()
                                    : "-"}
                            </Text>
                            <Text>
                                <b>Response note:</b> {request.responseNote ?? "None"}
                            </Text>
                        </>
                    )}
                    {request.status === "Pending" && (
                        <>
                            {decisionError && <Alert color="red">{decisionError}</Alert>}
                            <Textarea
                                label="Response note (optional)"
                                placeholder="Shown with your decision"
                                value={note}
                                onChange={(event) => setNote(event.currentTarget.value)}
                                maxLength={1000}
                                autosize
                                minRows={2}
                            />
                            <Group justify="flex-end">
                                <Button
                                    variant="light"
                                    color="red"
                                    leftSection={<IconX size={16} />}
                                    loading={sending === "reject"}
                                    disabled={sending !== null}
                                    onClick={() => void decide("reject")}
                                >
                                    Reject
                                </Button>
                                <Button
                                    color="green"
                                    leftSection={<IconCheck size={16} />}
                                    loading={sending === "approve"}
                                    disabled={sending !== null}
                                    onClick={() => void decide("approve")}
                                >
                                    Approve
                                </Button>
                            </Group>
                        </>
                    )}
                </Stack>
            )}
        </Modal>
    );
}

// Req 65-68: Coordinators list, search, filter and open removal requests.
export default function RemovalRequestsPage() {
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const [filters, setFilters] = useState<RemovalFilters>({});
    const [requests, setRequests] = useState<RemovalRequestRow[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    const [openId, setOpenId] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!isCoordinator) return;
        getAdvisors()
            .then(setAdvisors)
            .catch(() => undefined);
    }, [isCoordinator]);

    useEffect(() => {
        if (!isCoordinator) return;
        let cancelled = false;
        fetchRemovalRequests(filters)
            .then((result) => {
                if (!cancelled) setRequests(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [filters, isCoordinator, reloadKey]);

    function updateFilter(key: keyof RemovalFilters, value: string) {
        setRequests(null);
        setError(null);
        setFilters((current) => ({ ...current, [key]: value }));
    }

    if (!isCoordinator) {
        return <Alert color="red">Only coordinators can view removal requests.</Alert>;
    }

    const hasFilters = Object.values(filters).some((value) => value);

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Removal requests"
                subtitle="Mandatory-course removal requests from advisors"
            />

            <CoordinatorFilterPanel
                title="Find removal requests"
                description="Search requests and narrow results by advisor, status, or submission date."
                active={hasFilters}
                onReset={() => {
                    setRequests(null);
                    setError(null);
                    setFilters({});
                }}
            >
                <TextInput
                    label="Search"
                    placeholder="Student ID, course code, advisor name or email"
                    leftSection={<IconSearch size={16} />}
                    value={filters.search ?? ""}
                    onChange={(event) => updateFilter("search", event.currentTarget.value)}
                />

                <Select
                    label="Advisor"
                    placeholder="All advisors"
                    data={advisors.map((a) => ({ value: a.id, label: a.fullName }))}
                    value={filters.advisorId || null}
                    onChange={(value) => updateFilter("advisorId", value ?? "")}
                    searchable
                    clearable
                />

                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(value) => updateFilter("status", value ?? "")}
                    clearable
                />

                <TextInput
                    label="Date"
                    type="date"
                    value={filters.from ?? ""}
                    onChange={(event) => updateFilter("from", event.currentTarget.value)}
                />
            </CoordinatorFilterPanel>

            {error && <Alert color="red">{error}</Alert>}
            {!requests && !error && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}
            {requests && requests.length === 0 && (
                <Paper radius="xl" p={32}>
                    <Text c="dimmed">
                        {hasFilters
                            ? "No removal requests match these filters."
                            : "No removal requests yet."}
                    </Text>
                </Paper>
            )}
            {requests && requests.length > 0 && (
                <Paper radius="xl" p={24}>
                    <Table.ScrollContainer minWidth={700}>
                        <Table highlightOnHover>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Student ID</Table.Th>
                                    <Table.Th>Course</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Submitted</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {requests.map((request) => {
                                    const badge = REMOVAL_STATUS_BADGES[request.status];
                                    return (
                                        <Table.Tr
                                            key={request.id}
                                            tabIndex={0}
                                            aria-label="Open request details"
                                            onKeyDown={(event) => {
                                                if (event.key === "Enter") setOpenId(request.id);
                                            }}
                                            onClick={() => setOpenId(request.id)}
                                            style={{ cursor: "pointer" }}
                                        >
                                            <Table.Td>{request.studentId ?? "-"}</Table.Td>
                                            <Table.Td>{request.courseCode ?? "-"}</Table.Td>
                                            <Table.Td>
                                                <Text fw={600}>{request.advisor ?? "-"}</Text>
                                                <Text fz={13} c="dimmed">
                                                    {request.advisorEmail}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                {new Date(
                                                    request.submissionDate,
                                                ).toLocaleDateString()}
                                            </Table.Td>
                                            <Table.Td>
                                                <Badge
                                                    variant="light"
                                                    color={badge?.color ?? "gray"}
                                                >
                                                    {badge?.label ?? request.status}
                                                </Badge>
                                            </Table.Td>
                                        </Table.Tr>
                                    );
                                })}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                </Paper>
            )}

            {openId && (
                <RemovalRequestDetails
                    id={openId}
                    onClose={() => setOpenId(null)}
                    onDecided={() => {
                        setOpenId(null);
                        setRequests(null);
                        setReloadKey((key) => key + 1);
                    }}
                />
            )}
        </Stack>
    );
}
