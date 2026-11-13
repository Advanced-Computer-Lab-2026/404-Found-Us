import { ExtraHoursRequestDetails } from "../components/ExtraHoursRequestDetails.tsx";

import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconSearch, IconAdjustmentsHorizontal, IconChevronDown } from "@tabler/icons-react";
import "./extraHoursRequests.css";

import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import {
    EXTRA_HOURS_STATUS_BADGES,
    getExtraHoursRequests,
    type CoordinatorExtraHoursRequest,
    type ExtraHoursPerson,
    type ExtraHoursRequestFilters,
    type ExtraHoursStatus,
} from "../api/extraHours.ts";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
}

function getPersonName(person: ExtraHoursPerson | string): string {
    return typeof person === "string" ? person : person.fullName || "Unknown";
}

function getStudentId(person: ExtraHoursPerson | string): string {
    if (typeof person === "string") return "Not available";
    return person.student?.studentId || "Not available";
}

function formatDate(date: string): string {
    if (!date) return "Not available";

    return new Date(date).toLocaleDateString();
}

function getStatusBadge(status: ExtraHoursStatus) {
    const badge = EXTRA_HOURS_STATUS_BADGES[status];

    return (
        <Badge color={badge.color} variant="light">
            {badge.label}
        </Badge>
    );
}

// Req 84: Coordinator views requests.
// Req 85: Coordinator searches by Student ID.
// Req 86: Coordinator filters requests.
// Req 87: Coordinator makes a decision.
export function CoordinatorExtraHoursRequestsPage() {
    const { user } = useAuth();

    const [requests, setRequests] = useState<CoordinatorExtraHoursRequest[]>([]);

    const [allRequests, setAllRequests] = useState<CoordinatorExtraHoursRequest[]>([]);

    const [studentId, setStudentId] = useState("");
    const [moreFiltersOpened, setMoreFiltersOpened] = useState(false);
    const [advisorId, setAdvisorId] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    const [settlementOption, setSettlementOption] = useState<string | null>(null);

    const [settlementStatus, setSettlementStatus] = useState<string | null>(null);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

    const [refreshCounter, setRefreshCounter] = useState(0);

    // Load all requests to populate the filter dropdowns.
    useEffect(() => {
        if (!["Coordinator", "Administrator"].includes(user?.role ?? "")) return;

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
        if (!["Coordinator", "Administrator"].includes(user?.role ?? "")) return;

        let cancelled = false;

        async function loadRequests() {
            setLoading(true);
            setError(null);

            const filters: ExtraHoursRequestFilters = {
                studentId,
                advisorId: advisorId ?? "",
                status: (status ?? "") as ExtraHoursStatus | "",
                settlementOption: settlementOption ?? "",
                settlementStatus: settlementStatus ?? "",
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

        const timeout = window.setTimeout(() => {
            void loadRequests();
        }, 250);

        return () => {
            cancelled = true;
            window.clearTimeout(timeout);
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

    if (!["Coordinator", "Administrator"].includes(user?.role ?? "")) {
        return <Alert color="red">Only coordinators can view extra-hours requests.</Alert>;
    }

    // Build Advisor dropdown options from the unfiltered requests.
    const advisorOptions = Array.from(
        new Map(
            allRequests
                .filter((request) => typeof request.advisor !== "string")
                .map((request) => {
                    const advisor = request.advisor as ExtraHoursPerson;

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

    const hasUnsetOption = allRequests.some((request) => !request.settlementOption?.trim());

    const hasUnsetStatus = allRequests.some((request) => !request.settlementStatus?.trim());

    const settlementOptionOptions = [
        ...settlementOptionValues.map((value) => ({
            value,
            label: value,
        })),
        ...(hasUnsetOption ? [{ value: "__empty__", label: "Not set" }] : []),
    ];

    const settlementStatusOptions = [
        ...settlementStatusValues.map((value) => ({
            value,
            label: value,
        })),
        ...(hasUnsetStatus ? [{ value: "__empty__", label: "Not set" }] : []),
    ];

    function clearFilters() {
        setStudentId("");
        setAdvisorId(null);
        setStatus(null);
        setSettlementOption(null);
        setSettlementStatus(null);
    }

    return (
        <Stack gap={24} style={{ flex: 1 }} className="extra-hours-requests-page">
            <AppHeader
                title="Extra-hours requests"
                subtitle="Review advisor requests and manage extra-credit approvals"
            />

            {error && <Alert color="red">{error}</Alert>}

            <Paper radius="xl" p={24}>
                <Stack gap="md">
                    <Group justify="space-between" gap="sm">
                        <Text fw={600}>Find requests</Text>
                        <Group gap="xs">
                            {(studentId ||
                                advisorId ||
                                status ||
                                settlementOption ||
                                settlementStatus) && (
                                <Button
                                    variant="subtle"
                                    color="gray"
                                    size="compact-sm"
                                    onClick={clearFilters}
                                >
                                    Clear filters
                                </Button>
                            )}
                            <Button
                                variant={moreFiltersOpened ? "light" : "default"}
                                color="brand"
                                size="compact-sm"
                                leftSection={<IconAdjustmentsHorizontal size={16} />}
                                rightSection={
                                    <IconChevronDown
                                        size={14}
                                        style={{
                                            transform: moreFiltersOpened
                                                ? "rotate(180deg)"
                                                : undefined,
                                        }}
                                    />
                                }
                                aria-expanded={moreFiltersOpened}
                                aria-controls="extra-hours-settlement-filters"
                                onClick={() => setMoreFiltersOpened((opened) => !opened)}
                            >
                                More filters
                                {settlementOption || settlementStatus
                                    ? ` (${[settlementOption, settlementStatus].filter(Boolean).length})`
                                    : ""}
                            </Button>
                        </Group>
                    </Group>

                    <div className="extra-hours-primary-filters">
                        <TextInput
                            label="Student ID"
                            placeholder="Search student ID…"
                            radius="md"
                            leftSection={<IconSearch size={16} />}
                            value={studentId}
                            onChange={(event) => setStudentId(event.currentTarget.value)}
                        />

                        <Select
                            label="Advisor"
                            placeholder="All advisors"
                            radius="md"
                            data={advisorOptions}
                            searchable
                            clearable
                            value={advisorId}
                            onChange={setAdvisorId}
                        />

                        <Select
                            label="Coordinator decision"
                            radius="md"
                            placeholder="All decisions"
                            data={[
                                { value: "Pending", label: "Pending" },
                                { value: "Approved", label: "Approved" },
                                { value: "Rejected", label: "Rejected" },
                                { value: "Withdrawn", label: "Withdrawn" },
                                { value: "Cancelled", label: "Cancelled" },
                            ]}
                            clearable
                            value={status}
                            onChange={setStatus}
                        />
                    </div>

                    <div hidden={!moreFiltersOpened} id="extra-hours-settlement-filters">
                        <div className="extra-hours-settlement-filters">
                            <Select
                                label="Settlement option"
                                placeholder="All settlement options"
                                data={settlementOptionOptions}
                                clearable
                                value={settlementOption}
                                onChange={setSettlementOption}
                                radius="md"
                            />

                            <Select
                                label="Settlement status"
                                placeholder="All settlement statuses"
                                data={settlementStatusOptions}
                                clearable
                                value={settlementStatus}
                                onChange={setSettlementStatus}
                                radius="md"
                            />
                        </div>
                    </div>
                </Stack>
            </Paper>

            <Paper radius="xl" p="lg">
                <Stack gap="md">
                    <Group justify="space-between">
                        <Text fw={600}>Extra-hours requests</Text>

                        <Badge variant="light">{requests.length} requests</Badge>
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
                            <Table highlightOnHover verticalSpacing={16} horizontalSpacing={14}>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Student</Table.Th>
                                        <Table.Th>Student ID</Table.Th>
                                        <Table.Th>Advisor</Table.Th>
                                        <Table.Th>Extra hours</Table.Th>
                                        <Table.Th>Total cost</Table.Th>
                                        <Table.Th>Decision</Table.Th>
                                        <Table.Th>Submitted</Table.Th>
                                        <Table.Th>Details</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>

                                <Table.Tbody>
                                    {requests.map((request) => (
                                        <Table.Tr key={request._id}>
                                            <Table.Td>{getPersonName(request.student)}</Table.Td>

                                            <Table.Td>{getStudentId(request.student)}</Table.Td>

                                            <Table.Td>{getPersonName(request.advisor)}</Table.Td>

                                            <Table.Td>{request.totalHours}</Table.Td>

                                            <Table.Td>EGP {request.totalCost}</Table.Td>

                                            <Table.Td>{getStatusBadge(request.status)}</Table.Td>

                                            <Table.Td>{formatDate(request.createdAt)}</Table.Td>

                                            <Table.Td>
                                                <Button
                                                    size="xs"
                                                    variant="light"
                                                    onClick={() =>
                                                        setSelectedRequestId(request._id)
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

            <ExtraHoursRequestDetails
                key={selectedRequestId ?? "closed"}
                requestId={selectedRequestId}
                onClose={() => setSelectedRequestId(null)}
                onDecisionSaved={() => setRefreshCounter((current) => current + 1)}
            />
        </Stack>
    );
}
