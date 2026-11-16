import { useEffect, useState } from "react";
import { Alert, Badge, Box, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { Link } from "react-router";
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
import { statusColor } from "../components/ui/status.ts";
import { ApiError } from "../api/client.ts";
import {
    getMySwapRequests,
    type MySwapRequest,
    withdrawScheduleSwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";

function errorMessage(error: unknown): string {
    return error instanceof ApiError ? error.message : "Something went wrong";
}

function formatDate(value: string | null): string {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function SwapRequestRow({
    request,
    withdrawing,
    onWithdraw,
}: {
    request: MySwapRequest;
    withdrawing: boolean;
    onWithdraw: () => void;
}) {
    return (
        <RecordRow>
            <Stack gap={12}>
                <Group justify="space-between" align="flex-start" wrap="nowrap" gap={12}>
                    <Box miw={0}>
                        <Text fz={14} fw={650}>
                            {request.term?.name ?? "Schedule swap"}
                            {request.term?.academicYear ? ` · ${request.term.academicYear}` : ""}
                        </Text>
                        <Text fz={12} c="dimmed">
                            Submitted {formatDate(request.createdAt)}
                            {request.completedAt
                                ? ` · Completed ${formatDate(request.completedAt)}`
                                : ""}
                        </Text>
                    </Box>
                    <Badge color={statusColor(request.status)} variant="light">
                        {request.status}
                    </Badge>
                </Group>

                <Group gap={8} wrap="wrap">
                    <Badge variant="light" color="gray">
                        Original group {request.originalGroup}
                    </Badge>
                    <Badge variant="light" color="brand">
                        Current group {request.currentGroup}
                    </Badge>
                    {request.term?.season && (
                        <Badge variant="light" color="gray">
                            {request.term.season}
                        </Badge>
                    )}
                </Group>

                <Group justify="space-between" align="flex-end" wrap="wrap" gap={12}>
                    <Field label="Requested destination groups">
                        {request.desiredGroups.length > 0 ? (
                            <Group gap={6}>
                                {request.desiredGroups.map((group) => (
                                    <Badge key={group} color="gray" variant="light">
                                        Group {group}
                                    </Badge>
                                ))}
                            </Group>
                        ) : (
                            <Text fz={13} c="dimmed">
                                No destination groups recorded.
                            </Text>
                        )}
                    </Field>

                    {request.status === "Open" && (
                        <RowAction tone="danger" loading={withdrawing} onClick={onWithdraw}>
                            Withdraw request
                        </RowAction>
                    )}
                </Group>
            </Stack>
        </RecordRow>
    );
}

export function MySwapRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<MySwapRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<MySwapRequest | null>(null);
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
    const [withdrawError, setWithdrawError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const pagination = useListPagination(requests ?? []);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;

        getMySwapRequests()
            .then((result) => {
                if (!cancelled) setRequests(result.requests);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });

        return () => {
            cancelled = true;
        };
    }, [user?.role]);

    async function handleWithdraw() {
        if (!selectedRequest || withdrawingId) return;

        const request = selectedRequest;
        setWithdrawingId(request.id);
        setWithdrawError(null);
        setSuccessMessage(null);

        try {
            const result = await withdrawScheduleSwapRequest(request.id);
            setRequests((current) =>
                current
                    ? current.map((item) =>
                          item.id === request.id
                              ? {
                                    ...item,
                                    status: "Withdrawn",
                                    internalStatus: "withdrawn",
                                    updatedAt: result.request.withdrawnAt,
                                }
                              : item,
                      )
                    : current,
            );
            setSuccessMessage(result.message);
            setSelectedRequest(null);

            try {
                const refreshed = await getMySwapRequests();
                setRequests(refreshed.requests);
            } catch (refreshError) {
                setError(
                    `The request was withdrawn, but the list could not be refreshed: ${errorMessage(refreshError)}`,
                );
            }
        } catch (err) {
            setWithdrawError(errorMessage(err));
        } finally {
            setWithdrawingId(null);
        }
    }

    if (user?.role !== "Normal Student") {
        return (
            <PageStack>
                <ErrorState message="Only normal students can view their swap requests." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            {successMessage && <Alert color="green">{successMessage}</Alert>}
            {error && <ErrorState message={error} />}

            {!requests && !error && <LoadingState />}

            {requests && requests.length === 0 && (
                <EmptyState
                    title="You have no swap requests"
                    description="Requests you submit and any completed swaps will appear here."
                    action={
                        <Group justify="center" gap={8}>
                            <Button component={Link} to="/swap-schedule" color="brand">
                                Request a schedule swap
                            </Button>
                            <Button component={Link} to="/available-swaps" variant="default">
                                View available swaps
                            </Button>
                        </Group>
                    }
                />
            )}

            {requests && requests.length > 0 && (
                <Panel
                    title="Swap requests"
                    description={`${requests.length} ${requests.length === 1 ? "request" : "requests"}`}
                >
                    <Stack gap={8}>
                        {pagination.items.map((request) => (
                            <SwapRequestRow
                                key={request.id}
                                request={request}
                                withdrawing={withdrawingId === request.id}
                                onWithdraw={() => {
                                    setWithdrawError(null);
                                    setSelectedRequest(request);
                                }}
                            />
                        ))}
                    </Stack>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                </Panel>
            )}

            <Modal
                opened={selectedRequest !== null}
                onClose={() => {
                    if (!withdrawingId) {
                        setSelectedRequest(null);
                        setWithdrawError(null);
                    }
                }}
                title="Withdraw this swap request?"
                size="sm"
                closeOnClickOutside={!withdrawingId}
                closeOnEscape={!withdrawingId}
                withCloseButton={!withdrawingId}
            >
                {selectedRequest && (
                    <Stack gap={18}>
                        {withdrawError && <Alert color="red">{withdrawError}</Alert>}
                        <Text fz={14}>
                            This will close your request to move from Group{" "}
                            {selectedRequest.originalGroup} to one of the selected destination
                            groups. You cannot undo this action.
                        </Text>
                        <Group justify="flex-end" gap={10}>
                            <Button
                                variant="default"
                                disabled={Boolean(withdrawingId)}
                                onClick={() => {
                                    setSelectedRequest(null);
                                    setWithdrawError(null);
                                }}
                            >
                                Keep request
                            </Button>
                            <Button
                                color="red"
                                loading={withdrawingId === selectedRequest.id}
                                onClick={() => void handleWithdraw()}
                            >
                                Confirm withdrawal
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </PageStack>
    );
}
