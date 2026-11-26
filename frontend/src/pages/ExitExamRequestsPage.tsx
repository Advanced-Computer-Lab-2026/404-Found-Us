import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button, Select, Stack, Text } from "@mantine/core";
import { IconCertificate } from "@tabler/icons-react";
import { RequestExitExamModal } from "../components/RequestExitExamModal.tsx";
import { listExitExamRequests, type ExitExamRequest } from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { formatDateTime } from "../utils/format.ts";
import { showSuccess } from "../utils/feedback.ts";
import { errorMessage } from "../utils/errors.ts";

const STATUS_OPTIONS = [
    { value: "all", label: "All statuses" },
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "withdrawn", label: "Withdrawn" },
] as const;

export function ExitExamRequestsPage() {
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const advisor = user?.role === "Advisor";
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    // A coordinator starts with what needs a decision, an advisor with everything.
    const defaultChoice = coordinator ? "pending" : "all";
    const choice =
        STATUS_OPTIONS.find((option) => option.value === params.get("status"))?.value ??
        defaultChoice;
    const status = choice === "all" ? undefined : choice;
    const [items, setItems] = useState<ExitExamRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    // Req 108: the Advisor starts a request from here too, not only from a plan.
    const [requesting, setRequesting] = useState(false);

    const load = useCallback(
        async (showLoader = true) => {
            if (!advisor && !coordinator) return;
            if (showLoader) setLoading(true);
            try {
                setItems((await listExitExamRequests(status)).items);
                setError(null);
            } catch (err) {
                setError(errorMessage(err, "Could not load exit-exam requests."));
            } finally {
                if (showLoader) setLoading(false);
            }
        },
        [advisor, coordinator, status],
    );

    useEffect(() => {
        const initial = window.setTimeout(() => void load(), 0);
        const interval = window.setInterval(() => void load(false), 15000);
        return () => {
            window.clearTimeout(initial);
            window.clearInterval(interval);
        };
    }, [load]);

    if (!advisor && !coordinator)
        return <NoAccess text="Only advisors and coordinators can view exit-exam requests." />;

    function openRequest(item: ExitExamRequest) {
        navigate(`/exit-exam-requests/${item.id}`);
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Exit-exam requests"
                subtitle={
                    coordinator
                        ? "Review eligible exceptions requested by advisors"
                        : "Track exit-exam requests for your students"
                }
            />
            <FilterBar
                active={choice !== defaultChoice}
                onClear={() => setParams(new URLSearchParams(), { replace: true })}
                summary={`${items.length} matching request${items.length === 1 ? "" : "s"}`}
                actions={
                    advisor && (
                        <Button
                            size="xs"
                            leftSection={<IconCertificate size={16} />}
                            onClick={() => setRequesting(true)}
                        >
                            Request exit exam
                        </Button>
                    )
                }
            >
                <Select
                    label="Status"
                    value={choice}
                    allowDeselect={false}
                    data={STATUS_OPTIONS}
                    onChange={(value) => {
                        const next = new URLSearchParams();
                        if (value && value !== defaultChoice) next.set("status", value);
                        setParams(next, { replace: true });
                    }}
                    maw={280}
                />
            </FilterBar>
            {advisor && requesting && (
                <RequestExitExamModal
                    opened={requesting}
                    onClose={() => setRequesting(false)}
                    onRequested={() => {
                        showSuccess("Exit-exam request sent", "The coordinator will review it.");
                        void load();
                    }}
                />
            )}
            <DataTable<ExitExamRequest>
                rows={items}
                loading={loading}
                rowKey={(item) => item.id}
                error={error}
                onRetry={() => void load()}
                pageSize={10}
                noun="request"
                resetKey={choice}
                minWidth={850}
                onRowClick={openRequest}
                rowLabel={(item) => `Open ${item.student.fullName}'s request`}
                defaultSort={{ key: "requested", direction: "desc" }}
                empty={{
                    title: "No matching exit-exam requests",
                    text: coordinator
                        ? "New advisor requests will appear here automatically."
                        : "Use Request exit exam above, or start one from a student's graduation plan.",
                }}
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        sort: (item) => item.student.fullName,
                        render: (item) => (
                            <PersonCell
                                name={item.student.fullName}
                                detail={item.student.studentId}
                            />
                        ),
                    },
                    {
                        key: "course",
                        header: "Course",
                        sort: (item) => item.course.courseCode,
                        render: (item) => (
                            <>
                                <Text fz="sm" fw={600}>
                                    {item.course.courseCode}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {item.course.courseName}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        sort: (item) => item.advisor.fullName,
                        render: (item) => (
                            <>
                                <Text fz="sm">{item.advisor.fullName}</Text>
                                <Text fz="xs" c="dimmed">
                                    {item.advisor.email}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "requested",
                        header: "Requested",
                        nowrap: true,
                        sort: (item) => Date.parse(item.createdAt),
                        render: (item) => formatDateTime(item.createdAt),
                    },
                    {
                        key: "status",
                        header: "Status",
                        sort: (item) => item.status,
                        render: (item) => <StatusBadge status={item.status} />,
                    },
                ]}
            />
        </Stack>
    );
}
