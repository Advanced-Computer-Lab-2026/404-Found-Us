import { useEffect, useState } from "react";
import { ActionIcon, Alert, Button, Group, Modal, Stack, Text, Tooltip } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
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

/** "4", "4 or 6", "4, 1 or 6": the groups as a choice, not a list of moves. */
function groupChoice(groups: string[]): string {
    if (groups.length <= 1) return groups[0] ?? "—";
    return `${groups.slice(0, -1).join(", ")} or ${groups[groups.length - 1]}`;
}

/**
 * Req 38: where the request leads. A completed swap shows the one group the
 * student actually moved to, with what they had asked for under it; any other
 * request shows the groups it would accept, as a choice.
 */
function RequestedGroups({ request }: { request: MySwapRequest }) {
    if (request.movedTo) {
        // One line, so this row is as short as the others.
        return (
            <Text fz="sm">
                <Text span inherit fw={700}>
                    Group {request.movedTo}
                </Text>
                {request.desiredGroups.length > 1 && (
                    <Text span fz="xs" c="dimmed">
                        {" "}
                        · asked {groupChoice(request.desiredGroups)}
                    </Text>
                )}
            </Text>
        );
    }
    return <Text fz="sm">Group {groupChoice(request.desiredGroups)}</Text>;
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
                    requests && [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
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
                        width: "22%",
                        header: "From",
                        render: (request) =>
                            request.originalGroup ? `Group ${request.originalGroup}` : "—",
                    },
                    {
                        key: "to",
                        width: "26%",
                        header: "To",
                        render: (request) => <RequestedGroups request={request} />,
                    },
                    {
                        key: "submitted",
                        width: "22%",
                        header: "Submitted",
                        nowrap: true,
                        render: (request) => formatDate(request.createdAt),
                    },
                    {
                        // Req 38: Open, Completed, Withdrawn or Expired.
                        key: "status",
                        width: "24%",
                        header: "Status",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                    {
                        // Req 39: only an open request can be withdrawn. A small icon at
                        // the row's end, so the table stays quiet; the confirmation dialog
                        // spells out what withdrawing means.
                        key: "withdraw",
                        width: "6%",
                        header: "",
                        render: (request) =>
                            request.status === "Open" ? (
                                <Tooltip label="Withdraw request" withArrow>
                                    {/* Red on a light red tint: plainly something to click. */}
                                    <ActionIcon
                                        variant="light"
                                        color="red"
                                        size={30}
                                        radius="md"
                                        aria-label="Withdraw request"
                                        loading={withdrawingId === request.id}
                                        onClick={() => {
                                            setWithdrawError(null);
                                            setSelectedRequest(request);
                                        }}
                                    >
                                        <IconX size={16} />
                                    </ActionIcon>
                                </Tooltip>
                            ) : null,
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
