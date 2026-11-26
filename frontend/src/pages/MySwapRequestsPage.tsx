import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Modal, Stack, Text } from "@mantine/core";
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
import { formatDate } from "../utils/format.ts";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";

/** Req 38: every group asked for, and the one the student moved into, marked. */
function RequestedGroups({ request }: { request: MySwapRequest }) {
    const groups =
        request.movedTo && !request.desiredGroups.includes(request.movedTo)
            ? [...request.desiredGroups, request.movedTo]
            : request.desiredGroups;

    return (
        <Group gap={6}>
            {groups.map((group) => {
                const movedHere = group === request.movedTo;
                return (
                    <Badge
                        key={group}
                        variant={movedHere ? "filled" : "light"}
                        tt="none"
                        aria-label={movedHere ? `Group ${group}, where you moved` : undefined}
                    >
                        Group {group}
                    </Badge>
                );
            })}
        </Group>
    );
}

export function MySwapRequestsPage({ embedded = false }: { embedded?: boolean } = {}) {
    const { user } = useAuth();
    const [requests, setRequests] = useState<MySwapRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<MySwapRequest | null>(null);
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
    const [withdrawError, setWithdrawError] = useState<string | null>(null);
    const [refreshError, setRefreshError] = useState<string | null>(null);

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
            setRefreshError(null);

            try {
                const refreshed = await getMySwapRequests();
                setRequests(refreshed.requests);
            } catch (err) {
                // Kept apart from the load error so the table stays on screen.
                setRefreshError(
                    `The request was withdrawn, but the list could not be refreshed: ${errorMessage(err)}`,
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

            {refreshError && <Alert color="red">{refreshError}</Alert>}

            {/* Req 38 and 39: each request's groups and status, withdrawable while open. */}
            <DataTable<MySwapRequest>
                // Newest first, without sortable column headers.
                rows={
                    requests &&
                    [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                }
                rowKey={(request) => request.id}
                error={error}
                noun="request"
                pageSize={10}
                empty={{
                    title: "You have no swap requests",
                    text: "Requests you submit and any completed swaps will appear here.",
                    action: (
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
                    ),
                }}
                columns={[
                    {
                        key: "from",
                        width: "20%",
                        header: "From",
                        render: (request) =>
                            request.originalGroup ? `Group ${request.originalGroup}` : "—",
                    },
                    {
                        key: "to",
                        width: "20%",
                        header: "To",
                        render: (request) => <RequestedGroups request={request} />,
                    },
                    {
                        key: "submitted",
                        width: "20%",
                        header: "Submitted",
                        nowrap: true,
                        render: (request) => formatDate(request.createdAt),
                    },
                    {
                        key: "status",
                        width: "20%",
                        header: "Status",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                    {
                        key: "actions",
                        width: "20%",
                        header: "Actions",
                        render: (request) =>
                            request.status === "Open" ? (
                                <Button
                                    color="red"
                                    variant="light"
                                    size="xs"
                                    loading={withdrawingId === request.id}
                                    onClick={() => {
                                        setWithdrawError(null);
                                        setSelectedRequest(request);
                                    }}
                                >
                                    Withdraw
                                </Button>
                            ) : (
                                <Text fz="sm" c="dimmed">
                                    —
                                </Text>
                            ),
                    },
                ]}
            />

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
