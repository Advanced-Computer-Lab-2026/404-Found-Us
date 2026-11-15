import { useState } from "react";
import { Alert, Badge, Box, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { ApiError } from "../api/client.ts";
import {
    SLOT_CHANGE_STATUS_BADGES,
    formatSlot,
    withdrawSlotChangeRequest,
    type SlotChangeRequest,
} from "../api/slotChanges.ts";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

// Req 41 and 42: the advising student's slot-change requests, with withdraw on pending ones.
export function SlotChangeRequestList({
    requests,
    onUpdated,
    emptyText = "You have not requested any slot changes.",
}: {
    requests: SlotChangeRequest[];
    onUpdated: (request: SlotChangeRequest) => void;
    emptyText?: string;
}) {
    const [error, setError] = useState<string | null>(null);
    const [withdrawing, setWithdrawing] = useState<string | null>(null);

    async function handleWithdraw(id: string) {
        setWithdrawing(id);
        setError(null);
        try {
            const { request } = await withdrawSlotChangeRequest(id);
            onUpdated(request);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setWithdrawing(null);
        }
    }

    if (requests.length === 0) {
        return (
            <Paper radius="xl" p={32}>
                <Text c="dimmed">{emptyText}</Text>
            </Paper>
        );
    }

    return (
        <Stack gap={16}>
            {error && <Alert color="red">{error}</Alert>}
            {requests.map((request) => {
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
                                <Alert color={badge.color} variant="light" title="Advisor response">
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
