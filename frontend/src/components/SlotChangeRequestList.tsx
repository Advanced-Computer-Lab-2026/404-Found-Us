import { useState } from "react";
import { Alert, Box, Button, Group, Paper, Stack, Text } from "@mantine/core";
import {
    formatSlot,
    withdrawSlotChangeRequest,
    type SlotChangeRequest,
} from "../api/slotChanges.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { showSuccess } from "../utils/feedback.ts";
import { StatusBadge } from "./ui/StatusBadge.tsx";
import { EmptyState } from "./ui/PageStates.tsx";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import { statusColor } from "../utils/status.ts";
import { Paged } from "./ui/Paged.tsx";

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
            showSuccess("Request withdrawn");
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setWithdrawing(null);
        }
    }

    if (requests.length === 0) {
        return (
            <EmptyState
                framed
                icon={<IconArrowsLeftRight size={24} />}
                title="No slot-change requests"
                text={emptyText}
            />
        );
    }

    return (
        <Stack gap={16}>
            {error && <Alert color="red">{error}</Alert>}
            <Paged items={requests} noun="request">
                {(shown) => (
                    <Stack gap={16}>
                        {shown.map((request) => {
                            return (
                                <Paper key={request.id} p={24}>
                                    <Stack gap={10}>
                                        <Group justify="space-between" wrap="nowrap">
                                            <Box>
                                                <Text fw={600}>
                                                    {request.courseCode} {request.sessionType}
                                                </Text>
                                                <Text fz="xs" c="dimmed">
                                                    {request.courseName} · sent{" "}
                                                    {formatDateTime(request.createdAt)}
                                                </Text>
                                            </Box>
                                            <StatusBadge status={request.status} />
                                        </Group>

                                        <Text fz="sm">Current slot: {formatSlot(request.currentSlot)}</Text>
                                        {request.note && <Text fz="sm">Your note: {request.note}</Text>}

                                        {request.response && (
                                            <Alert
                                                color={statusColor(request.status)}
                                                variant="light"
                                                title="Advisor response"
                                            >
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
                )}
            </Paged>
        </Stack>
    );
}
