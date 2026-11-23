import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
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

export function ExitExamRequestsPage() {
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const advisor = user?.role === "Advisor";
    const navigate = useNavigate();
    const location = useLocation();
    const [params, setParams] = useSearchParams();
    const requestedStatus = params.get("status");
    const status =
        requestedStatus === "pending" ||
        requestedStatus === "approved" ||
        requestedStatus === "rejected"
            ? requestedStatus
            : coordinator
              ? "pending"
              : undefined;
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
        navigate(`/exit-exam-requests/${item.id}`, {
            state: { returnTo: `${location.pathname}${location.search}` },
        });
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
                active={Boolean(params.get("status"))}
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
                    placeholder="All statuses"
                    value={status ?? null}
                    clearable={!coordinator}
                    data={[
                        { value: "pending", label: "Pending" },
                        { value: "approved", label: "Approved" },
                        { value: "rejected", label: "Rejected" },
                    ]}
                    onChange={(value) => {
                        const next = new URLSearchParams();
                        if (value) next.set("status", value);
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
                resetKey={status ?? ""}
                minWidth={850}
                onRowClick={openRequest}
                rowLabel={(item) => `Open ${item.student.fullName}'s request`}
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
                        render: (item) => (
                            <>
                                <Text fz={14} fw={600}>
                                    {item.course.courseCode}
                                </Text>
                                <Text fz={13} c="dimmed">
                                    {item.course.courseName}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        render: (item) => (
                            <>
                                <Text fz={14}>{item.advisor.fullName}</Text>
                                <Text fz={13} c="dimmed">
                                    {item.advisor.email}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "requested",
                        header: "Requested",
                        nowrap: true,
                        render: (item) => formatDateTime(item.createdAt),
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (item) => <StatusBadge status={item.status} />,
                    },
                ]}
            />
        </Stack>
    );
}
