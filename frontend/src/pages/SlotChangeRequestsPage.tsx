import { useEffect, useState } from "react";
import { Alert, Badge, Box, Group, Stack, Text } from "@mantine/core";
import {
    EmptyState,
    ErrorState,
    Field,
    LoadingState,
    PageStack,
    Panel,
    RecordRow,
    RowAction,
} from "../components/ui/index.tsx";
import { ApiError } from "../api/client.ts";
import {
    SLOT_CHANGE_STATUS_BADGES,
    formatSlot,
    getMySlotChangeRequests,
    withdrawSlotChangeRequest,
    type SlotChangeRequest,
} from "../api/slotChanges.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

// Req 41 and 42: the advising student's slot-change requests, with withdraw on pending ones.
export function SlotChangeRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<SlotChangeRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [withdrawing, setWithdrawing] = useState<string | null>(null);
    const pagination = useListPagination(requests ?? []);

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
        return (
            <PageStack>
                <ErrorState message="Only advising students have slot-change requests." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            {error && <ErrorState message={error} />}
            {!requests && !error && <LoadingState />}
            {requests && requests.length === 0 && (
                <EmptyState
                    title="You have not requested any slot changes"
                    description="You can send one from My schedule while it is Ready for Student Review."
                />
            )}
            {requests && requests.length > 0 && (
                <Panel
                    title="Slot-change requests"
                    description={`${requests.length} ${requests.length === 1 ? "request" : "requests"}`}
                >
                    <Stack gap={8}>
                        {pagination.items.map((request) => {
                            const badge = SLOT_CHANGE_STATUS_BADGES[request.status];
                            return (
                                <RecordRow key={request.id}>
                                    <Stack gap={10}>
                                        <Group
                                            justify="space-between"
                                            align="flex-start"
                                            wrap="nowrap"
                                            gap={12}
                                        >
                                            <Box miw={0}>
                                                <Text fz={14} fw={650}>
                                                    {request.courseCode} {request.sessionType}
                                                </Text>
                                                <Text fz={12} c="dimmed">
                                                    {request.courseName} · sent{" "}
                                                    {new Date(request.createdAt).toLocaleString()}
                                                </Text>
                                            </Box>
                                            <Badge variant="light" color={badge.color}>
                                                {badge.label}
                                            </Badge>
                                        </Group>

                                        <Field label="Current slot">
                                            {formatSlot(request.currentSlot)}
                                        </Field>
                                        {request.note && (
                                            <Field label="Your note">{request.note}</Field>
                                        )}

                                        {request.response && (
                                            <Alert
                                                color={badge.color}
                                                variant="light"
                                                title="Advisor response"
                                            >
                                                <Stack gap={4}>
                                                    {request.response.message && (
                                                        <Text fz={14}>
                                                            {request.response.message}
                                                        </Text>
                                                    )}
                                                    {request.response.replacementSlot && (
                                                        <Text fz={14}>
                                                            Replacement slot:{" "}
                                                            {formatSlot(
                                                                request.response.replacementSlot,
                                                            )}
                                                        </Text>
                                                    )}
                                                </Stack>
                                            </Alert>
                                        )}

                                        {request.status === "pending" && (
                                            <Group justify="flex-end">
                                                <RowAction
                                                    tone="danger"
                                                    loading={withdrawing === request.id}
                                                    onClick={() => void handleWithdraw(request.id)}
                                                >
                                                    Withdraw request
                                                </RowAction>
                                            </Group>
                                        )}
                                    </Stack>
                                </RecordRow>
                            );
                        })}
                    </Stack>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                </Panel>
            )}
        </PageStack>
    );
}
