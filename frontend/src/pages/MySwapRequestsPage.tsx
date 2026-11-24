import { useEffect, useState } from "react";
import { Alert, Badge, Box, Button, Group, Modal, Paper, Stack, Text } from "@mantine/core";
import { Link } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    getMySwapRequests,
    type MySwapRequest,
    withdrawScheduleSwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { LoadingState, ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { Paged } from "../components/ui/Paged.tsx";

function SwapRequestCard({
    request,
    withdrawing,
    onWithdraw,
}: {
    request: MySwapRequest;
    withdrawing: boolean;
    onWithdraw: () => void;
}) {
    return (
        <Paper p={24} withBorder>
            <Stack gap={16}>
                <Group justify="space-between" align="flex-start" wrap="wrap" gap={12}>
                    <Box>
                        <Text fz="lg" fw={700}>
                            {request.term?.name ?? "Schedule swap"}
                            {request.term?.academicYear ? ` · ${request.term.academicYear}` : ""}
                        </Text>
                        <Text fz="xs" c="dimmed" mt={4}>
                            Submitted {formatDateTime(request.createdAt)}
                        </Text>
                        {request.updatedAt !== request.createdAt && (
                            <Text fz="xs" c="dimmed" mt={2}>
                                Last updated {formatDateTime(request.updatedAt)}
                            </Text>
                        )}
                    </Box>
                    <StatusBadge status={request.status} size="lg" />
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

                <Box>
                    <Text fz="sm" fw={600} mb={8}>
                        Requested destination groups
                    </Text>
                    {request.desiredGroups.length > 0 ? (
                        <Group gap={8}>
                            {request.desiredGroups.map((group) => (
                                <Badge key={group} color="brand" variant="outline">
                                    Group {group}
                                </Badge>
                            ))}
                        </Group>
                    ) : (
                        <Text fz="xs" c="dimmed">
                            No destination groups recorded.
                        </Text>
                    )}
                </Box>

                {request.completedAt && (
                    <Text fz="xs" c="dimmed">
                        Completed {formatDateTime(request.completedAt)}
                    </Text>
                )}

                {request.status === "Open" && (
                    <Group justify="flex-end">
                        <Button
                            color="red"
                            variant="light"
                            loading={withdrawing}
                            onClick={onWithdraw}
                        >
                            Withdraw request
                        </Button>
                    </Group>
                )}
            </Stack>
        </Paper>
    );
}

export function MySwapRequestsPage({ embedded = false }: { embedded?: boolean } = {}) {
    const { user } = useAuth();
    const [requests, setRequests] = useState<MySwapRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<MySwapRequest | null>(null);
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
    const [withdrawError, setWithdrawError] = useState<string | null>(null);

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
            showSuccess("Swap request withdrawn", result.message);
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
        return <NoAccess text="Only normal students can view their swap requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {!embedded && (
                <AppHeader
                    title="My swap requests"
                    subtitle="Track the status of your whole-schedule swap requests"
                />
            )}

            {error && <ErrorState message={error} />}

            {!requests && !error && (
                <LoadingState variant="list" />
            )}

            {requests && requests.length === 0 && (
                <Paper p={32} withBorder>
                    <Stack gap={12} align="flex-start">
                        <Text fw={600}>You have no swap requests</Text>
                        <Text fz="sm" c="dimmed">
                            Requests you submit and any completed swaps will appear here.
                        </Text>
                        <Group>
                            <Button component={Link} to="/swap-schedule" color="brand">
                                Request a schedule swap
                            </Button>
                            <Button
                                component={Link}
                                to="/available-swaps"
                                color="brand"
                                variant="light"
                            >
                                View available swaps
                            </Button>
                        </Group>
                    </Stack>
                </Paper>
            )}

            {requests && requests.length > 0 && (
                <Stack gap={16}>
                    <Text fz="sm" c="dimmed">
                        {requests.length} {requests.length === 1 ? "request" : "requests"}
                    </Text>
                    <Paged items={requests} noun="request">
                        {(shown) => (
                            <Stack gap={16}>
                                {shown.map((request) => (
                                    <SwapRequestCard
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
                        )}
                    </Paged>
                </Stack>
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
                centered
                radius="lg"
                size="sm"
                closeOnClickOutside={!withdrawingId}
                closeOnEscape={!withdrawingId}
                withCloseButton={!withdrawingId}
            >
                {selectedRequest && (
                    <Stack gap={18}>
                        {withdrawError && <Alert color="red">{withdrawError}</Alert>}
                        <Text fz="sm">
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
        </Stack>
    );
}
