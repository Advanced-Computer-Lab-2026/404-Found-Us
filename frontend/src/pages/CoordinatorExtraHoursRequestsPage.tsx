
import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Center,
    Divider,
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
import { IconSearch } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import {
    EXTRA_HOURS_STATUS_BADGES,
    getExtraHoursRequests,
    getExtraHoursRequestById,
    decideExtraHoursRequest,
    type CoordinatorExtraHoursRequest,
    type ExtraHoursPerson,
    type ExtraHoursRequestFilters,
    type ExtraHoursStatus,
} from "../api/extraHours.ts";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError
        ? err.message
        : "Something went wrong. Please try again.";
}

function getPersonName(
    person: ExtraHoursPerson | string,
): string {
    return typeof person === "string"
        ? person
        : person.fullName || "Unknown";
}

function getStudentId(
    person: ExtraHoursPerson | string,
): string {
    if (typeof person === "string") return "Not available";
    return person.student?.studentId || "Not available";
}

function getTermName(
    term: CoordinatorExtraHoursRequest["term"],
): string {
    if (typeof term === "string") return term;

    return [
        term.name,
        term.season,
        term.academicYear,
    ]
        .filter(Boolean)
        .join(" ");
}

function formatDate(date: string): string {
    if (!date) return "Not available";

    return new Date(date).toLocaleDateString();
}

function getSettlementValue(value?: string): string {
    return value?.trim() || "Not set";
}

function getStatusBadge(status: ExtraHoursStatus) {
    const badge = EXTRA_HOURS_STATUS_BADGES[status];

    return (
        <Badge color={badge.color} variant="light">
            {badge.label}
        </Badge>
    );
}

// Req 84: Coordinator views complete request details.
// Req 87: Coordinator approves or rejects a pending request.
function ExtraHoursDetails({
    requestId,
    onClose,
    onDecisionSaved,
}: {
    requestId: string | null;
    onClose: () => void;
    onDecisionSaved: () => void;
}) {
    const [request, setRequest] =
        useState<CoordinatorExtraHoursRequest | null>(null);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [decisionError, setDecisionError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    const [responseNote, setResponseNote] = useState("");
    const [savingDecision, setSavingDecision] = useState(false);

    useEffect(() => {
        if (!requestId) {
            setRequest(null);
            return;
        }

        let cancelled = false;

        async function loadDetails() {
            setLoading(true);
            setError(null);
            setDecisionError(null);
            setSuccess(null);
            setResponseNote("");
            setRequest(null);

            try {
                const result =
                    await getExtraHoursRequestById(requestId!);

                if (!cancelled) {
                    setRequest(result.request);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(errorMessage(err));
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadDetails();

        return () => {
            cancelled = true;
        };
    }, [requestId]);

    async function handleDecision(
        decision: "Approved" | "Rejected",
    ) {
        const trimmedNote = responseNote.trim();

        setDecisionError(null);
        setSuccess(null);

        if (!trimmedNote) {
            setDecisionError(
                "Please enter a response note before making a decision.",
            );
            return;
        }

        if (!request || request.status !== "Pending") {
            setDecisionError(
                "Only pending requests can be approved or rejected.",
            );
            return;
        }

        setSavingDecision(true);

        try {
            const result = await decideExtraHoursRequest(
                request._id,
                {
                    decision,
                    responseNote: trimmedNote,
                },
            );

            setRequest(result.request);
            setResponseNote("");

            setSuccess(
                decision === "Approved"
                    ? "The request has been approved successfully. It is now available for settlement."
                    : "The request has been rejected successfully.",
            );

            onDecisionSaved();
        } catch (err) {
            setDecisionError(errorMessage(err));
        } finally {
            setSavingDecision(false);
        }
    }

    return (
        <Modal
            opened={Boolean(requestId)}
            onClose={onClose}
            title="Extra-hours request details"
            size="lg"
            centered
        >
            {loading && (
                <Center p="xl">
                    <Loader />
                </Center>
            )}

            {error && <Alert color="red">{error}</Alert>}

            {request && (
                <Stack gap="md">
                    {success && (
                        <Alert color="green">
                            {success}
                        </Alert>
                    )}

                    {decisionError && (
                        <Alert color="red">
                            {decisionError}
                        </Alert>
                    )}

                    <Group justify="space-between">
                        <Text fw={600}>Request decision</Text>
                        {getStatusBadge(request.status)}
                    </Group>

                    <Divider />

                    <Text fw={600}>Student information</Text>
                    <Text>
                        Student: {getPersonName(request.student)}
                    </Text>
                    <Text>
                        Student ID: {getStudentId(request.student)}
                    </Text>

                    <Divider />

                    <Text fw={600}>Advisor information</Text>
                    <Text>
                        Advisor: {getPersonName(request.advisor)}
                    </Text>

                    <Divider />

                    <Text fw={600}>Academic information</Text>
                    <Text>Term: {getTermName(request.term)}</Text>
                    <Text>
                        Submitted: {formatDate(request.createdAt)}
                    </Text>

                    <Divider />

                    <Text fw={600}>Requested courses and costs</Text>

                    {request.courses.map((line, index) => {
                        const course =
                            typeof line.course === "string"
                                ? null
                                : line.course;

                        return (
                            <Paper
                                key={`${course?._id ?? line.course}-${index}`}
                                withBorder
                                radius="md"
                                p="sm"
                            >
                                <Text fw={600}>
                                    {course
                                        ? `${course.courseCode} - ${course.courseName}`
                                        : String(line.course)}
                                </Text>

                                <Text size="sm">
                                    Hours: {line.hours}
                                </Text>

                                <Text size="sm">
                                    Course type:{" "}
                                    {line.isRepeated
                                        ? "Repeated"
                                        : "New"}
                                </Text>

                                <Text size="sm">
                                    Price per hour: EGP{" "}
                                    {line.pricePerHour}
                                </Text>

                                <Text size="sm">
                                    Subtotal: EGP {line.subtotal}
                                </Text>
                            </Paper>
                        );
                    })}

                    <Divider />

                    <Text fw={600}>
                        Total hours: {request.totalHours}
                    </Text>

                    <Text fw={600}>
                        Total cost: EGP {request.totalCost}
                    </Text>

                    <Divider />

                    <Text fw={600}>Eligibility checks</Text>

                    <Text>
                        Allowance:{" "}
                        {request.eligibilityChecks.allowance} hours
                    </Text>

                    <Text>
                        Total after request:{" "}
                        {request.eligibilityChecks.totalAfterRequest} hours
                    </Text>

                    <Text>
                        Graduating within one year:{" "}
                        {request.eligibilityChecks.graduatingWithinYear
                            ? "Yes"
                            : "No"}
                    </Text>

                    <Text>
                        Eligibility passed:{" "}
                        {request.eligibilityChecks.passed
                            ? "Yes"
                            : "No"}
                    </Text>

                    <Divider />

                    <Text fw={600}>Coordinator decision</Text>

                    <Text>
                        Decision: {request.status}
                    </Text>

                    <Text>
                        Response note:{" "}
                        {request.responseNote || "No response note"}
                    </Text>

                    <Text>
                        Decision date:{" "}
                        {request.decidedAt
                            ? formatDate(request.decidedAt)
                            : "Not decided"}
                    </Text>

                    {request.status === "Pending" && (
                        <>
                            <Divider />

                            <Text fw={600}>
                                Make a decision
                            </Text>

                            <Textarea
                                label="Response note"
                                placeholder="Explain the reason for approving or rejecting this request..."
                                description="A response note is required for both decisions."
                                minRows={3}
                                value={responseNote}
                                onChange={(event) =>
                                    setResponseNote(event.currentTarget.value)
                                }
                                required
                            />

                            <Group grow>
                                <Button
                                    color="green"
                                    loading={savingDecision}
                                    disabled={
                                        !responseNote.trim() ||
                                        savingDecision
                                    }
                                    onClick={() =>
                                        void handleDecision("Approved")
                                    }
                                >
                                    Approve request
                                </Button>

                                <Button
                                    color="red"
                                    variant="light"
                                    loading={savingDecision}
                                    disabled={
                                        !responseNote.trim() ||
                                        savingDecision
                                    }
                                    onClick={() =>
                                        void handleDecision("Rejected")
                                    }
                                >
                                    Reject request
                                </Button>
                            </Group>
                        </>
                    )}

                    <Divider />

                    <Text fw={600}>Settlement information</Text>

                    <Text>
                        Settlement option:{" "}
                        {getSettlementValue(request.settlementOption)}
                    </Text>

                    <Text>
                        Settlement status:{" "}
                        {getSettlementValue(request.settlementStatus)}
                    </Text>

                    <Button
                        onClick={onClose}
                        variant="light"
                        fullWidth
                    >
                        Close
                    </Button>
                </Stack>
            )}
        </Modal>
    );
}

// Req 84: Coordinator views requests.
// Req 85: Coordinator searches by Student ID.
// Req 86: Coordinator filters requests.
// Req 87: Coordinator makes a decision.
export function CoordinatorExtraHoursRequestsPage() {
    const { user } = useAuth();

    const [requests, setRequests] = useState<
        CoordinatorExtraHoursRequest[]
    >([]);

    const [allRequests, setAllRequests] = useState<
        CoordinatorExtraHoursRequest[]
    >([]);

    const [studentId, setStudentId] = useState("");
    const [advisorId, setAdvisorId] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    const [settlementOption, setSettlementOption] =
        useState<string | null>(null);

    const [settlementStatus, setSettlementStatus] =
        useState<string | null>(null);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [selectedRequestId, setSelectedRequestId] =
        useState<string | null>(null);

    const [refreshCounter, setRefreshCounter] = useState(0);

    // Load all requests to populate the filter dropdowns.
    useEffect(() => {
        if (user?.role !== "Coordinator") return;

        let cancelled = false;

        async function loadAllRequests() {
            try {
                const result = await getExtraHoursRequests();

                if (!cancelled) {
                    setAllRequests(result.requests);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(errorMessage(err));
                }
            }
        }

        void loadAllRequests();

        return () => {
            cancelled = true;
        };
    }, [user?.role, refreshCounter]);

    // Req 85 and Req 86: Search and filter through the backend API.
    useEffect(() => {
        if (user?.role !== "Coordinator") return;

        let cancelled = false;

        async function loadRequests() {
            setLoading(true);
            setError(null);

            const filters: ExtraHoursRequestFilters = {
                studentId,
                advisorId: advisorId ?? "",
                status: (status ?? "") as ExtraHoursStatus | "",
                settlementOption:
                    settlementOption === "__empty__"
                        ? ""
                        : settlementOption ?? "",
                settlementStatus:
                    settlementStatus === "__empty__"
                        ? ""
                        : settlementStatus ?? "",
            };

            try {
                const result = await getExtraHoursRequests(filters);

                if (!cancelled) {
                    setRequests(result.requests);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(errorMessage(err));
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadRequests();

        return () => {
            cancelled = true;
        };
    }, [
        user?.role,
        studentId,
        advisorId,
        status,
        settlementOption,
        settlementStatus,
        refreshCounter,
    ]);

    if (user?.role !== "Coordinator") {
        return (
            <Alert color="red">
                Only coordinators can view extra-hours requests.
            </Alert>
        );
    }

    // Build Advisor dropdown options from the unfiltered requests.
    const advisorOptions = Array.from(
        new Map(
            allRequests
                .filter(
                    (request) =>
                        typeof request.advisor !== "string",
                )
                .map((request) => {
                    const advisor =
                        request.advisor as ExtraHoursPerson;

                    return [
                        advisor._id,
                        {
                            value: advisor._id,
                            label: advisor.fullName,
                        },
                    ];
                }),
        ).values(),
    );

    // Use existing settlement values; do not invent payment options.
    const settlementOptionValues = Array.from(
        new Set(
            allRequests
                .map((request) => request.settlementOption?.trim())
                .filter((value): value is string => Boolean(value)),
        ),
    );

    const settlementStatusValues = Array.from(
        new Set(
            allRequests
                .map((request) => request.settlementStatus?.trim())
                .filter((value): value is string => Boolean(value)),
        ),
    );

    const hasUnsetOption = allRequests.some(
        (request) => !request.settlementOption?.trim(),
    );

    const hasUnsetStatus = allRequests.some(
        (request) => !request.settlementStatus?.trim(),
    );

    const settlementOptionOptions = [
        ...settlementOptionValues.map((value) => ({
            value,
            label: value,
        })),
        ...(hasUnsetOption
            ? [{ value: "__empty__", label: "Not set" }]
            : []),
    ];

    const settlementStatusOptions = [
        ...settlementStatusValues.map((value) => ({
            value,
            label: value,
        })),
        ...(hasUnsetStatus
            ? [{ value: "__empty__", label: "Not set" }]
            : []),
    ];

    function clearFilters() {
        setStudentId("");
        setAdvisorId(null);
        setStatus(null);
        setSettlementOption(null);
        setSettlementStatus(null);
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Extra Hours Requests"
                subtitle="View, search, and filter extra-hours requests submitted by Advisors"
            />

            {error && <Alert color="red">{error}</Alert>}

            <Paper radius="xl" p="lg">
                <Stack gap="md">
                    <Text fw={600}>Search and filters</Text>

                    <TextInput
                        label="Search by Student ID"
                        placeholder="Enter student ID"
                        leftSection={<IconSearch size={16} />}
                        value={studentId}
                        onChange={(event) =>
                            setStudentId(event.currentTarget.value)
                        }
                    />

                    <Select
                        label="Requesting Advisor"
                        placeholder="All Advisors"
                        data={advisorOptions}
                        searchable
                        clearable
                        value={advisorId}
                        onChange={setAdvisorId}
                    />

                    <Select
                        label="Coordinator decision"
                        placeholder="All decisions"
                        data={[
                            { value: "Pending", label: "Pending" },
                            { value: "Approved", label: "Approved" },
                            { value: "Rejected", label: "Rejected" },
                            { value: "Withdrawn", label: "Withdrawn" },
                        ]}
                        clearable
                        value={status}
                        onChange={setStatus}
                    />

                    <Select
                        label="Settlement option"
                        placeholder="All settlement options"
                        data={settlementOptionOptions}
                        clearable
                        value={settlementOption}
                        onChange={setSettlementOption}
                    />

                    <Select
                        label="Settlement status"
                        placeholder="All settlement statuses"
                        data={settlementStatusOptions}
                        clearable
                        value={settlementStatus}
                        onChange={setSettlementStatus}
                    />

                    <Button
                        variant="light"
                        color="gray"
                        onClick={clearFilters}
                        w="fit-content"
                    >
                        Clear filters
                    </Button>
                </Stack>
            </Paper>

            <Paper radius="xl" p="lg">
                <Stack gap="md">
                    <Group justify="space-between">
                        <Text fw={600}>Extra-hours requests</Text>

                        <Badge variant="light">
                            {requests.length} requests
                        </Badge>
                    </Group>

                    {loading ? (
                        <Center p="xl">
                            <Loader />
                        </Center>
                    ) : requests.length === 0 ? (
                        <Text c="dimmed" ta="center" py="xl">
                            No extra-hours requests found.
                        </Text>
                    ) : (
                        <Table.ScrollContainer minWidth={750}>
                            <Table striped highlightOnHover>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Student</Table.Th>
                                        <Table.Th>Student ID</Table.Th>
                                        <Table.Th>Advisor</Table.Th>
                                        <Table.Th>Total hours</Table.Th>
                                        <Table.Th>Total cost</Table.Th>
                                        <Table.Th>Decision</Table.Th>
                                        <Table.Th>Submitted</Table.Th>
                                        <Table.Th>Details</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>

                                <Table.Tbody>
                                    {requests.map((request) => (
                                        <Table.Tr key={request._id}>
                                            <Table.Td>
                                                {getPersonName(request.student)}
                                            </Table.Td>

                                            <Table.Td>
                                                {getStudentId(request.student)}
                                            </Table.Td>

                                            <Table.Td>
                                                {getPersonName(request.advisor)}
                                            </Table.Td>

                                            <Table.Td>
                                                {request.totalHours}
                                            </Table.Td>

                                            <Table.Td>
                                                EGP {request.totalCost}
                                            </Table.Td>

                                            <Table.Td>
                                                {getStatusBadge(request.status)}
                                            </Table.Td>

                                            <Table.Td>
                                                {formatDate(request.createdAt)}
                                            </Table.Td>

                                            <Table.Td>
                                                <Button
                                                    size="xs"
                                                    variant="light"
                                                    onClick={() =>
                                                        setSelectedRequestId(
                                                            request._id,
                                                        )
                                                    }
                                                >
                                                    View details
                                                </Button>
                                            </Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    )}
                </Stack>
            </Paper>

            <ExtraHoursDetails
                requestId={selectedRequestId}
                onClose={() => setSelectedRequestId(null)}
                onDecisionSaved={() =>
                    setRefreshCounter((current) => current + 1)
                }
            />
        </Stack>
    );
}
