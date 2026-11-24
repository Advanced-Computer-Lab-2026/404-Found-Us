import { useEffect, useState } from "react";
import { Alert, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { SlotChangeDecisionPanel } from "../components/SlotChangeDecisionPanel.tsx";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import {
    formatSlot,
    getSlotChangeRequest,
    getSlotChangeRequests,
    type SlotChangeFilters,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess, LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";
import { statusColor } from "../utils/status.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "withdrawn", label: "Withdrawn" },
];

// Req 46: one request opened from the results.
function SlotChangeDetails({
    id,
    onClose,
    onDecided,
}: {
    id: string;
    onClose: () => void;
    onDecided: () => void;
}) {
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

    return (
        <Modal opened onClose={onClose} title="Slot-change request" size="lg">
            {error && <ErrorState message={error} />}
            {!request && !error && <LoadingState variant="list" rows={3} />}
            {request && (
                <Stack gap={12}>
                    <StatusBadge status={request.status} w="fit-content" />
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
                        <b>Submitted:</b> {formatDateTime(request.createdAt)}
                    </Text>
                    {request.withdrawnAt && (
                        <Text>
                            <b>Withdrawn:</b> {formatDateTime(request.withdrawnAt)}
                        </Text>
                    )}
                    {request.response && (
                        <Alert color={statusColor(request.status)} title="Response">
                            <Stack gap={4}>
                                {request.response.message && (
                                    <Text fz="sm">{request.response.message}</Text>
                                )}
                                {request.response.replacementSlot && (
                                    <Text fz="sm">
                                        Replacement slot:{" "}
                                        {formatSlot(request.response.replacementSlot)}
                                    </Text>
                                )}
                            </Stack>
                        </Alert>
                    )}
                    {request.status === "pending" && (
                        <SlotChangeDecisionPanel
                            request={request}
                            onDecided={(decided) => {
                                setRequest(decided);
                                onDecided();
                                showSuccess(
                                    decided.status === "approved"
                                        ? "Slot change approved"
                                        : "Slot change rejected",
                                    "The student can see your decision.",
                                );
                            }}
                        />
                    )}
                </Stack>
            )}
        </Modal>
    );
}

const DEFAULT_FILTERS = {
    search: "",
    status: "",
    advisorId: "",
    courseCode: "",
    from: "",
    to: "",
};

// Req 43-46: Advisors see their students' requests, Coordinators see all.
export function SlotChangeReviewPage() {
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const allowed = isCoordinator || user?.role === "Advisor";
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(
        () => getSlotChangeRequests(applied as SlotChangeFilters),
        appliedKey,
        { enabled: allowed },
    );
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    const [openId, setOpenId] = useState<string | null>(null);

    useEffect(() => {
        if (!isCoordinator) return;
        getAdvisors()
            .then(setAdvisors)
            .catch(() => undefined);
    }, [isCoordinator]);

    if (!allowed) {
        return <NoAccess text="Only advisors and coordinators can view slot-change requests." />;
    }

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

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, student name or course code"
                filterCount={filterCount}
                active={active}
                onClear={clear}
            >
                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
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
                        onChange={(advisorId) => setFilters({ advisorId })}
                        searchable
                        clearable
                    />
                )}
                <TextInput
                    label="Course"
                    placeholder="e.g. CSEN 301"
                    value={filters.courseCode}
                    onChange={(event) => setFilters({ courseCode: event.currentTarget.value })}
                />
                <TextInput
                    label="Submitted from"
                    type="date"
                    value={filters.from}
                    max={filters.to || undefined}
                    onChange={(event) => setFilters({ from: event.currentTarget.value })}
                />
                <TextInput
                    label="Submitted to"
                    type="date"
                    value={filters.to}
                    min={filters.from || undefined}
                    onChange={(event) => setFilters({ to: event.currentTarget.value })}
                />
            </FilterBar>

            <DataTable<StaffSlotChangeRequest>
                rows={data?.requests}
                rowKey={(request) => request.id}
                error={error}
                onRetry={reload}
                noun="request"
                pageSize={10}
                resetKey={appliedKey}
                onRowClick={(request) => setOpenId(request.id)}
                rowLabel={(request) =>
                    `Open ${request.student?.fullName ?? "student"}'s request for ${request.courseCode}`
                }
                empty={
                    active
                        ? {
                              title: "No slot-change requests match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No slot-change requests yet",
                              text: "They appear here when a student asks for a different slot.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (request) => (
                            <PersonCell
                                name={request.student?.fullName ?? "Student"}
                                detail={request.student?.studentId ?? request.student?.email}
                            />
                        ),
                    },
                    {
                        key: "course",
                        header: "Course",
                        render: (request) => `${request.courseCode} ${request.sessionType}`,
                    },
                    {
                        key: "slot",
                        header: "Current slot",
                        render: (request) =>
                            `${request.currentSlot.day} ${request.currentSlot.startTime}`,
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        render: (request) => request.advisor?.fullName ?? "—",
                    },
                    {
                        key: "submitted",
                        header: "Submitted",
                        nowrap: true,
                        render: (request) => formatDate(request.createdAt),
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                ]}
            />

            {openId && (
                <SlotChangeDetails id={openId} onClose={() => setOpenId(null)} onDecided={reload} />
            )}
        </Stack>
    );
}
