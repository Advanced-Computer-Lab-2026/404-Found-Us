import { Alert, Box, Group, Paper, Stack, Text } from "@mantine/core";
import { IconCertificate, IconMessage } from "@tabler/icons-react";
import { getMyExitExamRequests, type MyExitExamRequest } from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";
import { statusColor } from "../utils/status.ts";
import { Paged } from "../components/ui/Paged.tsx";

function RequestCard({ request }: { request: MyExitExamRequest }) {
    const { course, advisor, response, status } = request;
    const decision = status === "approved" ? "Approved" : "Rejected";
    const by = response?.coordinatorName ? ` by ${response.coordinatorName}` : "";

    return (
        <Paper p={24}>
            <Stack gap={16}>
                <Group justify="space-between" align="flex-start" gap={12}>
                    <Box>
                        <Text fw={700} fz="lg">
                            {course.courseCode} · {course.courseName}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            Submitted by {advisor.fullName} on {formatDateTime(request.submittedAt)}
                        </Text>
                    </Box>
                    <StatusBadge
                        status={status}
                        label={status === "pending" ? "Awaiting the coordinator" : undefined}
                        size="lg"
                    />
                </Group>

                {response ? (
                    <Alert
                        icon={<IconMessage size={18} />}
                        color={statusColor(status)}
                        title={`${decision}${by} · ${formatDateTime(response.decidedAt)}`}
                    >
                        <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
                            {response.note || "No note was added."}
                        </Text>
                    </Alert>
                ) : (
                    <Text fz="sm" c="dimmed">
                        The coordinator has not responded yet.
                    </Text>
                )}
            </Stack>
        </Paper>
    );
}

/**
 * Req 115: an Advising Student sees the status and the Coordinator's response
 * for the exit-exam requests their Advisor submitted for them.
 */
export function MyExitExamRequestsPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student";
    const { data, error, reload } = useLoad(getMyExitExamRequests, "", {
        enabled: allowed,
        fallback: "Could not load your exit-exam requests.",
    });

    if (!allowed) {
        return <NoAccess text="Only advising students can view their exit-exam requests." />;
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Exit-exam requests"
                subtitle="Requests your advisor submitted for you, and the coordinator's response"
            />

            {error && <ErrorState message={error} onRetry={reload} />}
            {!data && !error && <LoadingState />}
            {data?.items.length === 0 && (
                <EmptyState
                    framed
                    icon={<IconCertificate size={24} />}
                    title="No exit-exam requests"
                    text="No exit-exam request has been submitted for you. If your advisor submits one, you can follow it here."
                />
            )}
            <Paged items={data?.items ?? []} noun="request">
                {(shown) => (
                    <Stack gap={24}>
                        {shown.map((request) => (
                            <RequestCard key={request.id} request={request} />
                        ))}
                    </Stack>
                )}
            </Paged>
        </Stack>
    );
}
