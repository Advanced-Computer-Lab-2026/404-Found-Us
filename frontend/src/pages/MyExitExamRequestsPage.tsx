import { useEffect, useState } from "react";
import { Alert, Badge, Box, Center, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import { IconMessage } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import { getMyExitExamRequests, type ExitExamStatus, type MyExitExamRequest } from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";

const STATUS: Record<ExitExamStatus, { label: string; color: string }> = {
    pending: { label: "Awaiting the Coordinator", color: "orange" },
    approved: { label: "Approved", color: "green" },
    rejected: { label: "Rejected", color: "red" },
};

/**
 * Req 115: an Advising Student sees the status and the Coordinator's response
 * for the exit-exam requests their Advisor submitted for them.
 */
export function MyExitExamRequestsPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student";
    const [items, setItems] = useState<MyExitExamRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getMyExitExamRequests()
            .then((response) => {
                if (!cancelled) setItems(response.items);
            })
            .catch((err: unknown) => {
                if (!cancelled)
                    setError(err instanceof ApiError ? err.message : "Could not load your exit-exam requests.");
            });
        return () => {
            cancelled = true;
        };
    }, [allowed]);

    return (
        <Stack gap={20}>
            <AppHeader
                title="Exit-exam requests"
                subtitle="Requests your Advisor submitted for you, and the Coordinator's response"
            />

            {!allowed && <Alert color="red">Only advising students can view their exit-exam requests.</Alert>}
            {error && <Alert color="red">{error}</Alert>}
            {allowed && !items && !error && (
                <Center py={60}>
                    <Loader color="brand" />
                </Center>
            )}

            {items && items.length === 0 && (
                <Paper radius="xl" p={40} withBorder>
                    <Text fw={600} ta="center">
                        No exit-exam request has been submitted for you
                    </Text>
                </Paper>
            )}

            {items?.map((item) => {
                const status = STATUS[item.status];
                return (
                    <Paper key={item.id} radius="xl" p="lg" withBorder>
                        <Group justify="space-between" align="flex-start" wrap="wrap">
                            <Box>
                                <Text fw={700} fz={18}>
                                    {item.course.courseCode} · {item.course.courseName}
                                </Text>
                                <Text fz={14} c="dimmed">
                                    Submitted by {item.advisor.fullName} on{" "}
                                    {new Date(item.submittedAt).toLocaleString()}
                                </Text>
                            </Box>
                            <Badge color={status.color} variant="light" size="xl">
                                {status.label}
                            </Badge>
                        </Group>

                        {item.response ? (
                            <Alert
                                mt="md"
                                radius="lg"
                                icon={<IconMessage size={20} />}
                                color={item.status === "approved" ? "green" : "red"}
                                title={`${item.status === "approved" ? "Approved" : "Rejected"}${
                                    item.response.coordinatorName ? ` by ${item.response.coordinatorName}` : ""
                                } · ${new Date(item.response.decidedAt).toLocaleString()}`}
                            >
                                <Text fz={15} style={{ whiteSpace: "pre-wrap" }}>
                                    {item.response.note}
                                </Text>
                            </Alert>
                        ) : (
                            <Text fz={14} c="dimmed" mt="md">
                                The Coordinator has not responded yet.
                            </Text>
                        )}
                    </Paper>
                );
            })}
        </Stack>
    );
}
