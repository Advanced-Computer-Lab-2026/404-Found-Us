// The record dialog styles, including this page's removal-* classes
import "../components/ui/recordDetails.css";
import { useEffect, useState } from "react";
import {
    Alert,
    Button,
    Group,
    Modal,
    Select,
    Stack,
    Text,
    TextInput,
    Textarea,
} from "@mantine/core";
import { IconBook2, IconCheck, IconX } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import {
    REASON_LABELS,
    decideRemovalRequest,
    fetchRemovalRequests,
    getRemovalRequest,
    type RemovalFilters,
    type RemovalRequestDetails,
    type RemovalRequestRow,
} from "../api/removalRequests.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess, LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";

const STATUS_OPTIONS = ["Pending", "Approved", "Rejected"].map((s) => ({ value: s, label: s }));

// Req 68: one request opened from the results.
function RemovalRequestDetails({
    id,
    onClose,
    onDecided,
}: {
    id: string;
    onClose: () => void;
    onDecided: (decision: "approve" | "reject") => void;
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
            onDecided(decision);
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

    return (
        <Modal
            opened
            onClose={onClose}
            title="Course removal request"
            size={920}
            centered
            className="record-dialog"
        >
            {error && <ErrorState message={error} />}
            {!request && !error && <LoadingState variant="list" rows={3} />}
            {request && (
                <Stack gap={18}>
                    <div className="record-summary removal-course-summary">
                        <span className="record-summary-icon" aria-hidden="true">
                            <IconBook2 size={24} stroke={1.5} />
                        </span>
                        <div className="record-summary-value">
                            <Text size="xs" c="dimmed">
                                Mandatory course to remove
                            </Text>
                            <Text size="lg" fw={700}>
                                {request.course?.code ?? "Unavailable course"}
                            </Text>
                            {request.course?.name && (
                                <Text size="sm" c="dimmed">
                                    {request.course.name}
                                </Text>
                            )}
                        </div>
                        <div className="record-summary-status">
                            <StatusBadge status={request.status} />
                        </div>
                    </div>
                    {/* Two columns, so the dialog fits on the screen: who and when on the
                        left, the reason and the decision on the right. */}
                    <div className="removal-body">
                        <Stack gap={16} miw={0}>
                            <div>
                                <Text size="xs" c="dimmed" mb={8}>
                                    Student
                                </Text>
                                <PersonCell
                                    name={request.student?.fullName ?? "Unavailable student"}
                                    detail={[
                                        request.student?.studentId ?? "No student ID",
                                        request.student?.email,
                                    ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                />
                            </div>
                            <div>
                                <Text size="xs" c="dimmed" mb={4}>
                                    Requested by advisor
                                </Text>
                                <Text size="sm" fw={500}>
                                    {request.advisor?.fullName ?? "Not assigned"}
                                </Text>
                                {request.advisor?.email && (
                                    <Text size="xs" c="dimmed">
                                        {request.advisor.email}
                                    </Text>
                                )}
                            </div>
                            <div className="removal-request-dates">
                                <div>
                                    <Text size="xs" c="dimmed">
                                        Submitted
                                    </Text>
                                    <Text
                                        size="xs"
                                        component="time"
                                        dateTime={request.submissionDate}
                                    >
                                        {formatDateTime(request.submissionDate)}
                                    </Text>
                                </div>
                                {request.status !== "Pending" && (
                                    <div>
                                        <Text size="xs" c="dimmed">
                                            {request.status === "Approved"
                                                ? "Approved"
                                                : "Rejected"}
                                        </Text>
                                        {request.respondedAt ? (
                                            <Text
                                                size="xs"
                                                component="time"
                                                dateTime={request.respondedAt}
                                            >
                                                {formatDateTime(request.respondedAt)}
                                            </Text>
                                        ) : (
                                            <Text size="xs" c="dimmed">
                                                Date not recorded
                                            </Text>
                                        )}
                                    </div>
                                )}
                            </div>
                        </Stack>

                        <Stack gap={16} miw={0}>
                            <div>
                                <Text size="xs" c="dimmed" mb={4}>
                                    Reason for removal
                                </Text>
                                <Text size="sm" fw={500}>
                                    {REASON_LABELS[request.reason] ?? request.reason}
                                </Text>
                                {(request.explanation || request.otherReason) && (
                                    <div className="removal-request-note">
                                        <Text size="xs" c="dimmed" mb={4}>
                                            Advisor's explanation
                                        </Text>
                                        <Text size="sm">
                                            {request.explanation || request.otherReason}
                                        </Text>
                                    </div>
                                )}
                            </div>
                            {request.status !== "Pending" && request.responseNote && (
                                <div>
                                    <Text size="xs" c="dimmed" mb={4}>
                                        Coordinator's response
                                    </Text>
                                    <Text size="sm" className="removal-response-note">
                                        {request.responseNote}
                                    </Text>
                                </div>
                            )}
                            {request.status === "Pending" && (
                                <div>
                                    {decisionError && (
                                        <Alert color="red" mb={10}>
                                            {decisionError}
                                        </Alert>
                                    )}
                                    <Textarea
                                        label="Your decision: response note (optional)"
                                        placeholder="Shown with your decision"
                                        value={note}
                                        onChange={(event) => setNote(event.currentTarget.value)}
                                        maxLength={1000}
                                        autosize
                                        minRows={2}
                                        maxRows={4}
                                    />
                                    <Group justify="flex-end" mt={12}>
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
                                </div>
                            )}
                        </Stack>
                    </div>
                </Stack>
            )}
        </Modal>
    );
}

const DEFAULT_FILTERS = { search: "", advisorId: "", status: "", from: "", to: "" };

// Req 65-68: Coordinators list, search, filter and open removal requests.
export default function RemovalRequestsPage() {
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(
        () => fetchRemovalRequests(applied as RemovalFilters),
        appliedKey,
        { enabled: isCoordinator },
    );
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    const [openId, setOpenId] = useState<string | null>(null);

    useEffect(() => {
        if (!isCoordinator) return;
        getAdvisors()
            .then(setAdvisors)
            .catch(() => undefined);
    }, [isCoordinator]);

    if (!isCoordinator) {
        return <NoAccess text="Only coordinators can view removal requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Removal requests"
                subtitle="Mandatory-course removal requests from advisors"
            />

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student name, email or ID, course code, or advisor"
                filterCount={filterCount}
                active={active}
                onClear={clear}
            >
                <Select
                    label="Advisor"
                    placeholder="All advisors"
                    data={advisors.map((a) => ({ value: a.id, label: a.fullName }))}
                    value={filters.advisorId || null}
                    onChange={(advisorId) => setFilters({ advisorId })}
                    searchable
                    clearable
                />
                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                    clearable
                />
                <TextInput
                    label="Submitted from"
                    type="date"
                    value={filters.from}
                    onChange={(event) => setFilters({ from: event.currentTarget.value })}
                />
                <TextInput
                    label="Submitted through"
                    type="date"
                    value={filters.to}
                    min={filters.from || undefined}
                    onChange={(event) => setFilters({ to: event.currentTarget.value })}
                />
            </FilterBar>

            <DataTable<RemovalRequestRow>
                rows={data}
                rowKey={(request) => request.id}
                error={error}
                onRetry={reload}
                noun="request"
                pageSize={10}
                resetKey={appliedKey}
                onRowClick={(request) => setOpenId(request.id)}
                rowLabel={(request) =>
                    `Open the request for ${request.courseCode ?? "a course"} of ${request.studentName ?? request.studentId ?? "a student"}`
                }
                empty={
                    active
                        ? {
                              title: "No removal requests match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No removal requests yet",
                              text: "Requests from advisors appear here.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (request) => (
                            <PersonCell
                                name={request.studentName ?? "Student"}
                                detail={request.studentEmail}
                            />
                        ),
                    },
                    {
                        key: "id",
                        header: "ID",
                        nowrap: true,
                        render: (request) => request.studentId ?? "—",
                    },
                    {
                        key: "course",
                        header: "Course",
                        render: (request) => request.courseCode ?? "—",
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        align: "left",
                        render: (request) => (
                            <PersonCell
                                name={request.advisor ?? "Advisor"}
                                detail={request.advisorEmail}
                            />
                        ),
                    },
                    {
                        key: "submitted",
                        header: "Submitted",
                        nowrap: true,
                        render: (request) => formatDate(request.submissionDate),
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                ]}
            />

            {openId && (
                <RemovalRequestDetails
                    id={openId}
                    onClose={() => setOpenId(null)}
                    onDecided={(decision) => {
                        setOpenId(null);
                        reload();
                        showSuccess(
                            decision === "approve" ? "Removal approved" : "Removal rejected",
                            decision === "approve"
                                ? "The course is no longer mandatory for this student."
                                : "The course stays mandatory.",
                        );
                    }}
                />
            )}
        </Stack>
    );
}
