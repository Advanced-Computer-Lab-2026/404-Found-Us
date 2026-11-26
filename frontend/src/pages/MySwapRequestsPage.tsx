import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Modal, Paper, Stack, Text } from "@mantine/core";
import { IconArrowRight, IconCheck } from "@tabler/icons-react";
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
import { LoadingState, ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { Paged } from "../components/ui/Paged.tsx";

/** Req 38 and 39: a request's groups and status, and withdrawing it while it is open. */
function SwapRequestCard({
    request,
    withdrawing,
    onWithdraw,
}: {
    request: MySwapRequest;
    withdrawing: boolean;
    onWithdraw: () => void;
}) {
    const groups =
        request.movedTo && !request.desiredGroups.includes(request.movedTo)
            ? [...request.desiredGroups, request.movedTo]
            : request.desiredGroups;

    return (
        <Paper px={24} py={16} withBorder>
            <Group justify="space-between" gap={16}>
                <Stack gap={4}>
                    <Group gap={12}>
                        {request.originalGroup && (
                            <Text fw={700}>Group {request.originalGroup}</Text>
                        )}
                        <IconArrowRight
                            size={18}
                            color="var(--mantine-color-gray-5)"
                            aria-label="to"
                        />
                        {/* Req 38: every group asked for, and the one the student moved into. */}
                        <Group gap={8}>
                            {groups.map((group) => {
                                const movedHere = group === request.movedTo;
                                return (
                                    <Badge
                                        key={group}
                                        color="brand"
                                        variant={movedHere ? "filled" : "light"}
                                        size="lg"
                                        tt="none"
                                        leftSection={
                                            movedHere ? (
                                                <IconCheck size={14} stroke={3} />
                                            ) : undefined
                                        }
                                        aria-label={
                                            movedHere
                                                ? `Group ${group}, where you moved`
                                                : undefined
                                        }
                                    >
                                        Group {group}
                                    </Badge>
                                );
                            })}
                        </Group>
                    </Group>
                    {request.completedByMe && (
                        <Text fz="xs" c="dimmed">
                            Another student&apos;s request, accepted by you
                        </Text>
                    )}
                </Stack>

                <Group gap={12}>
                    <StatusBadge status={request.status} size="lg" />
                    {request.status === "Open" && (
                        <Button
                            color="red"
                            variant="light"
                            loading={withdrawing}
                            onClick={onWithdraw}
                        >
                            Withdraw
                        </Button>
                    )}
                </Group>
            </Group>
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

            {!requests && !error && <LoadingState variant="list" />}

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
                <Paged items={requests} noun="request">
                    {(shown) => (
                        <Stack gap={12}>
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
                            {selectedRequest.originalGroup ?? "—"} to one of the selected
                            destination groups. You cannot undo this action.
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
