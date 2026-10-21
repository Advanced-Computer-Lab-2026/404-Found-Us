import { useEffect, useState } from "react";
import { Alert, Badge, Box, Button, Center, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import {
    SLOT_CHANGE_STATUS_BADGES,
    formatSlot,
    getMySlotChangeRequests,
    withdrawSlotChangeRequest,
    type SlotChangeRequest,
} from "../api/slotChanges.ts";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

// Req 41 and 42: the advising student's slot-change requests, with withdraw on pending ones.
export function SlotChangeRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<SlotChangeRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [withdrawing, setWithdrawing] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getMySlotChangeRequests()
            .then((result) => {
                if (!cancelled) setRequests(result.requests);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, []);

    async function handleWithdraw(id: string) {
        setWithdrawing(id);
        setError(null);
        try {
            const { request } = await withdrawSlotChangeRequest(id);
            setRequests((current) =>
                current ? current.map((item) => (item.id === id ? request : item)) : current,
            );
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setWithdrawing(null);
        }
    }

    if (user?.role !== "Advising Student") {
        return <Alert color="red">Only advising students have slot-change requests.</Alert>;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Slot-change requests"
                subtitle="Requests to change one lecture, tutorial or lab slot in your schedule"
            />
            {error && <Alert color="red">{error}</Alert>}
            {!requests && !error && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}
            {requests && requests.length === 0 && (
                <Paper radius="xl" p={32}>
                    <Text c="dimmed">
                        You have not requested any slot changes. You can send one from My schedule
                        while it is Ready for Student Review.
                    </Text>
                </Paper>
            )}
            {requests?.map((request) => {
                const badge = SLOT_CHANGE_STATUS_BADGES[request.status];
                return (
                    <Paper key={request.id} radius="xl" p={24}>
                        <Stack gap={10}>
                            <Group justify="space-between" wrap="nowrap">
                                <Box>
                                    <Text fw={600}>
                                        {request.courseCode} {request.sessionType}
                                    </Text>
                                    <Text fz={13} c="dimmed">
                                        {request.courseName} · sent{" "}
                                        {new Date(request.createdAt).toLocaleString()}
                                    </Text>
                                </Box>
                                <Badge variant="light" color={badge.color}>
                                    {badge.label}
                                </Badge>
                            </Group>

                            <Text fz={14}>Current slot: {formatSlot(request.currentSlot)}</Text>
                            {request.note && <Text fz={14}>Your note: {request.note}</Text>}

                            {request.response && (
                                <Alert
                                    color={badge.color}
                                    variant="light"
                                    title="Advisor response"
                                >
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
                                <Button
                                    variant="light"
                                    color="red"
                                    w="fit-content"
                                    loading={withdrawing === request.id}
                                    onClick={() => void handleWithdraw(request.id)}
                                >
                                    Withdraw request
                                </Button>
                            )}
                        </Stack>
                    </Paper>
                );
            })}
        </Stack>
    );
}
