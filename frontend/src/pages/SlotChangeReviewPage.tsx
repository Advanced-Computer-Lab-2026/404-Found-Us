import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Center,
    Grid,
    Loader,
    Modal,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { SlotChangeDecisionPanel } from "../components/SlotChangeDecisionPanel.tsx";
import { ApiError } from "../api/client.ts";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import {
    SLOT_CHANGE_STATUS_BADGES,
    formatSlot,
    getSlotChangeRequest,
    getSlotChangeRequests,
    type SlotChangeFilters,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "withdrawn", label: "Withdrawn" },
];

// Req 46: one request opened from the results.
function SlotChangeDetails({ id, onClose }: { id: string; onClose: () => void }) {
    const [request, setRequest] = useState<StaffSlotChangeRequest | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getSlotChangeRequest(id)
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

    const badge = request ? SLOT_CHANGE_STATUS_BADGES[request.status] : null;

    return (
        <Modal opened onClose={onClose} title="Slot-change request" radius="lg" size="lg">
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
                        <b>Advisor:</b> {request.advisor?.fullName ?? "Not assigned"}
                    </Text>
                    <Text>
                        <b>Course:</b> {request.courseCode} {request.courseName}
                    </Text>
                    <Text>
                        <b>Component:</b> {request.sessionType}
                    </Text>
                    <Text>
                        <b>Current slot:</b> {formatSlot(request.currentSlot)}
                    </Text>
                    <Text>
                        <b>Student note:</b> {request.note ?? "None"}
                    </Text>
                    <Text>
                        <b>Submitted:</b> {new Date(request.createdAt).toLocaleString()}
                    </Text>
                    {request.withdrawnAt && (
                        <Text>
                            <b>Withdrawn:</b> {new Date(request.withdrawnAt).toLocaleString()}
                        </Text>
                    )}
                    {request.response && (
                        <Alert color={badge.color} variant="light" title="Response">
                            <Stack gap={4}>
                                {request.response.message && (
                                    <Text fz={14}>{request.response.message}</Text>
                                )}
                                {request.response.replacementSlot && (
                                    <Text fz={14}>
                                        Replacement slot:{" "}
                                        {formatSlot(request.response.replacementSlot)}
                                    </Text>
                                )}
                            </Stack>
                        </Alert>
                    )}
                    {request.status === "pending" && (
                        <SlotChangeDecisionPanel request={request} onDecided={setRequest} />
                    )}
                </Stack>
            )}
        </Modal>
    );
}

// Req 43-46: Advisors see their students' requests, Coordinators see all.
export function SlotChangeReviewPage() {
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const [filters, setFilters] = useState<SlotChangeFilters>({});
    const [requests, setRequests] = useState<StaffSlotChangeRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    const [openId, setOpenId] = useState<string | null>(null);

    useEffect(() => {
        if (!isCoordinator) return;
        getAdvisors()
            .then(setAdvisors)
            .catch(() => undefined);
    }, [isCoordinator]);

    useEffect(() => {
        let cancelled = false;
        getSlotChangeRequests(filters)
            .then((result) => {
                if (!cancelled) setRequests(result.requests);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [filters]);

    function updateFilter(key: keyof SlotChangeFilters, value: string) {
        setRequests(null);
        setError(null);
        setFilters((current) => ({ ...current, [key]: value }));
    }

    if (user?.role !== "Advisor" && user?.role !== "Coordinator") {
        return (
            <Alert color="red">Only advisors and coordinators can view slot-change requests.</Alert>
        );
    }

    const hasFilters = Object.values(filters).some((value) => value);

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Slot-change requests"
                subtitle={
                    isCoordinator
                        ? "Every advising student's slot-change requests"
                        : "Slot-change requests from your advising students"
                }
            />

            <Paper radius="xl" p={24}>
                <Grid>
                    <Grid.Col span={{ base: 12, md: 4 }}>
                        <TextInput
                            label="Search"
                            placeholder="Student ID, student name or course code"
                            leftSection={<IconSearch size={16} />}
                            value={filters.search ?? ""}
                            onChange={(event) => updateFilter("search", event.currentTarget.value)}
                        />
                    </Grid.Col>
                    <Grid.Col span={{ base: 6, md: 2 }}>
                        <Select
                            label="Status"
                            placeholder="Any"
                            data={STATUS_OPTIONS}
                            value={filters.status || null}
                            onChange={(value) => updateFilter("status", value ?? "")}
                            clearable
                        />
                    </Grid.Col>
                    {isCoordinator && (
                        <Grid.Col span={{ base: 6, md: 2 }}>
                            <Select
                                label="Advisor"
                                placeholder="Any"
                                data={advisors.map((advisor) => ({
                                    value: advisor.id,
                                    label: advisor.fullName,
                                }))}
                                value={filters.advisorId || null}
                                onChange={(value) => updateFilter("advisorId", value ?? "")}
                                searchable
                                clearable
                            />
                        </Grid.Col>
                    )}
                    <Grid.Col span={{ base: 6, md: 2 }}>
                        <TextInput
                            label="Course"
                            placeholder="e.g. CSEN 301"
                            value={filters.courseCode ?? ""}
                            onChange={(event) =>
                                updateFilter("courseCode", event.currentTarget.value)
                            }
                        />
                    </Grid.Col>
                    <Grid.Col span={{ base: 6, md: isCoordinator ? 1 : 2 }}>
                        <TextInput
                            label="From"
                            type="date"
                            value={filters.from ?? ""}
                            onChange={(event) => updateFilter("from", event.currentTarget.value)}
                        />
                    </Grid.Col>
                    <Grid.Col span={{ base: 6, md: isCoordinator ? 1 : 2 }}>
                        <TextInput
                            label="To"
                            type="date"
                            value={filters.to ?? ""}
                            onChange={(event) => updateFilter("to", event.currentTarget.value)}
                        />
                    </Grid.Col>
                </Grid>
                {hasFilters && (
                    <Button
                        variant="subtle"
                        color="gray"
                        mt={12}
                        onClick={() => {
                            setRequests(null);
                            setFilters({});
                        }}
                    >
                        Clear filters
                    </Button>
                )}
            </Paper>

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
                            ? "No slot-change requests match these filters."
                            : "No slot-change requests yet."}
                    </Text>
                </Paper>
            )}
            {requests && requests.length > 0 && (
                <Paper radius="xl" p={24}>
                    <Table.ScrollContainer minWidth={700}>
                        <Table highlightOnHover>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Student</Table.Th>
                                    <Table.Th>Course</Table.Th>
                                    <Table.Th>Current slot</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Submitted</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {requests.map((request) => {
                                    const badge = SLOT_CHANGE_STATUS_BADGES[request.status];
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
                                            <Table.Td>
                                                <Text fw={600}>
                                                    {request.student?.fullName ?? "Student"}
                                                </Text>
                                                <Text fz={13} c="dimmed">
                                                    {request.student?.studentId ??
                                                        request.student?.email}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                {request.courseCode} {request.sessionType}
                                            </Table.Td>
                                            <Table.Td>
                                                {request.currentSlot.day}{" "}
                                                {request.currentSlot.startTime}
                                            </Table.Td>
                                            <Table.Td>{request.advisor?.fullName ?? "-"}</Table.Td>
                                            <Table.Td>
                                                {new Date(request.createdAt).toLocaleDateString()}
                                            </Table.Td>
                                            <Table.Td>
                                                <Badge variant="light" color={badge.color}>
                                                    {badge.label}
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

            {openId && <SlotChangeDetails id={openId} onClose={() => setOpenId(null)} />}
        </Stack>
    );
}
