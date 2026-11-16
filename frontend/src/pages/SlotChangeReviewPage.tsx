import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Modal,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    SimpleGrid,
} from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { SlotChangeDecisionPanel } from "../components/SlotChangeDecisionPanel.tsx";
import {
    EmptyState,
    ErrorState,
    Field,
    FilterPanel,
    LoadingState,
    PageStack,
    Panel,
    TableFrame,
} from "../components/ui/index.tsx";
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
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";
import { StudentProfileLink } from "../components/StudentProfileLink.tsx";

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
        <Modal opened onClose={onClose} title="Slot-change request" size="lg">
            {error && <ErrorState message={error} />}
            {!request && !error && <LoadingState label="Loading request…" />}
            {request && badge && (
                <Stack gap={12}>
                    <Badge variant="light" color={badge.color} w="fit-content">
                        {badge.label}
                    </Badge>
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={12}>
                        <Field label="Student">
                            {request.student?.fullName ?? "Student"} (
                            {request.student?.studentId ?? request.student?.email})
                        </Field>
                        <Field label="Advisor">{request.advisor?.fullName ?? "Not assigned"}</Field>
                        <Field label="Course">
                            {request.courseCode} {request.courseName}
                        </Field>
                        <Field label="Component">{request.sessionType}</Field>
                        <Field label="Current slot">{formatSlot(request.currentSlot)}</Field>
                        <Field label="Submitted">
                            {new Date(request.createdAt).toLocaleString()}
                        </Field>
                        {request.withdrawnAt && (
                            <Field label="Withdrawn">
                                {new Date(request.withdrawnAt).toLocaleString()}
                            </Field>
                        )}
                    </SimpleGrid>
                    <Field label="Student note">{request.note ?? "None"}</Field>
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
    const pagination = useListPagination(requests ?? [], JSON.stringify(filters));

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
            <PageStack>
                <ErrorState message="Only advisors and coordinators can view slot-change requests." />
            </PageStack>
        );
    }

    const hasFilters = Object.values(filters).some((value) => value);

    return (
        <PageStack>
            <FilterPanel
                active={hasFilters}
                onClear={() => {
                    setRequests(null);
                    setFilters({});
                }}
            >
                <TextInput
                    aria-label="Search slot-change requests"
                    placeholder="Search by student ID, student name or course code"
                    leftSection={<IconSearch size={16} />}
                    value={filters.search ?? ""}
                    onChange={(event) => updateFilter("search", event.currentTarget.value)}
                />
                <SimpleGrid cols={{ base: 1, sm: 2, lg: isCoordinator ? 5 : 4 }} spacing={12}>
                    <Select
                        label="Status"
                        placeholder="All statuses"
                        data={STATUS_OPTIONS}
                        value={filters.status || null}
                        onChange={(value) => updateFilter("status", value ?? "")}
                        clearable
                    />
                    {isCoordinator && (
                        <Select
                            label="Advisor"
                            placeholder="All advisors"
                            data={advisors.map((advisor) => ({
                                value: advisor.id,
                                label: advisor.fullName,
                            }))}
                            value={filters.advisorId || null}
                            onChange={(value) => updateFilter("advisorId", value ?? "")}
                            searchable
                            clearable
                        />
                    )}
                    <TextInput
                        label="Course"
                        placeholder="e.g. CSEN 301"
                        value={filters.courseCode ?? ""}
                        onChange={(event) => updateFilter("courseCode", event.currentTarget.value)}
                    />
                    <TextInput
                        label="From"
                        type="date"
                        value={filters.from ?? ""}
                        onChange={(event) => updateFilter("from", event.currentTarget.value)}
                    />
                    <TextInput
                        label="To"
                        type="date"
                        value={filters.to ?? ""}
                        onChange={(event) => updateFilter("to", event.currentTarget.value)}
                    />
                </SimpleGrid>
            </FilterPanel>

            <Panel
                flush
                title="Slot-change requests"
                description={
                    requests
                        ? `${requests.length} ${requests.length === 1 ? "request" : "requests"}`
                        : undefined
                }
            >
                {error && <ErrorState message={error} />}
                {!requests && !error && <LoadingState label="Loading requests…" />}
                {requests && requests.length === 0 && (
                    <EmptyState
                        title={hasFilters ? "No matching requests" : "No slot-change requests yet"}
                        description={
                            hasFilters
                                ? "No slot-change requests match these filters."
                                : "Slot-change requests from advising students will appear here."
                        }
                    />
                )}
                {requests && requests.length > 0 && (
                    <>
                    <TableFrame>
                        <Table className="ui-table" highlightOnHover miw={760}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Student</Table.Th>
                                    <Table.Th>Course</Table.Th>
                                    <Table.Th>Current slot</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Submitted</Table.Th>
                                    <Table.Th pr={20}>Status</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((request) => {
                                    const badge = SLOT_CHANGE_STATUS_BADGES[request.status];
                                    return (
                                        <Table.Tr
                                            key={request.id}
                                            onClick={() => setOpenId(request.id)}
                                            style={{ cursor: "pointer" }}
                                        >
                                            <Table.Td pl={20}>
                                                {request.student?.studentId ? (
                                                <StudentProfileLink
                                                    studentId={request.student.studentId}
                                                >
                                                <Text fw={600} fz={14}>
                                                    {request.student?.fullName ?? "Student"}
                                                </Text>
                                                <Text fz={13} c="dimmed" className="ui-nowrap">
                                                    {request.student?.studentId ??
                                                        request.student?.email}
                                                </Text>
                                                </StudentProfileLink>
                                                ) : (
                                                    <Text fw={600} fz={14}>Student</Text>
                                                )}
                                            </Table.Td>
                                            <Table.Td className="ui-nowrap">
                                                {request.courseCode} {request.sessionType}
                                            </Table.Td>
                                            <Table.Td className="ui-nowrap">
                                                {request.currentSlot.day}{" "}
                                                {request.currentSlot.startTime}
                                            </Table.Td>
                                            <Table.Td>{request.advisor?.fullName ?? "—"}</Table.Td>
                                            <Table.Td className="ui-nowrap">
                                                {new Date(request.createdAt).toLocaleDateString()}
                                            </Table.Td>
                                            <Table.Td pr={20}>
                                                <Badge variant="light" color={badge.color}>
                                                    {badge.label}
                                                </Badge>
                                            </Table.Td>
                                        </Table.Tr>
                                    );
                                })}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>

            {openId && <SlotChangeDetails id={openId} onClose={() => setOpenId(null)} />}
        </PageStack>
    );
}
