import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Modal, Paper, Stack, Text } from "@mantine/core";
import { IconArrowRight, IconArrowsLeftRight } from "@tabler/icons-react";
import { Link } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    completeScheduleSwap,
    getEligibleSwapGroups,
    getOpenSwapRequests,
    type CompleteSwapResponse,
    type OpenSwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { weekOf } from "../components/schedule/scheduleWeek.ts";
import { errorMessage } from "../utils/errors.ts";
import { LoadingState, ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { Paged } from "../components/ui/Paged.tsx";

function OpenSwapRequestCard({
    request,
    completing,
    onComplete,
}: {
    request: OpenSwapRequest;
    completing: boolean;
    onComplete: () => void;
}) {
    const { meetings } = request.schedule;
    const daysOff = weekOf(meetings)
        .filter((day) => day.isDayOff)
        .map((day) => day.day);

    return (
        <Paper px={24} py={16} withBorder>
            <Group justify="space-between" gap={16}>
                <Stack gap={4}>
                    {/* Req 36: the requester's current group and the groups they want. */}
                    <Group gap={12}>
                        <Text fw={700}>Group {request.currentGroup}</Text>
                        <IconArrowRight
                            size={18}
                            color="var(--mantine-color-gray-5)"
                            aria-label="to"
                        />
                        <Group gap={8}>
                            {request.desiredGroups.map((group) => (
                                <Badge
                                    key={group}
                                    color="brand"
                                    variant="light"
                                    size="lg"
                                    tt="none"
                                >
                                    Group {group}
                                </Badge>
                            ))}
                        </Group>
                    </Group>
                    <Text fz="xs" c="dimmed">
                        {daysOff.length > 0 ? `Days off: ${daysOff.join(", ")}` : "No days off"}
                    </Text>
                </Stack>

                <Group gap={10}>
                    <Button
                        component={Link}
                        to={`/available-swaps/compare/${encodeURIComponent(request.id)}`}
                        variant="default"
                        leftSection={<IconArrowsLeftRight size={16} />}
                    >
                        Compare
                    </Button>
                    <Button color="brand" loading={completing} onClick={onComplete}>
                        Complete swap
                    </Button>
                </Group>
            </Group>
        </Paper>
    );
}

export function OpenSwapRequestsPage({ embedded = false }: { embedded?: boolean } = {}) {
    const { user } = useAuth();
    const [requests, setRequests] = useState<OpenSwapRequest[] | null>(null);
    const [myGroup, setMyGroup] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<OpenSwapRequest | null>(null);
    const [completingId, setCompletingId] = useState<string | null>(null);
    const [completionError, setCompletionError] = useState<string | null>(null);
    const [completionResult, setCompletionResult] = useState<CompleteSwapResponse | null>(null);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;

        // The group is only shown, so the requests do not wait for it.
        Promise.all([getOpenSwapRequests(), getEligibleSwapGroups().catch(() => null)])
            .then(([result, swaps]) => {
                if (cancelled) return;
                setRequests(result.requests);
                setMyGroup(swaps?.currentStudyGroup ?? null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });

        return () => {
            cancelled = true;
        };
    }, [user?.role]);

    async function handleCompleteSwap() {
        if (!selectedRequest || completingId) return;

        const request = selectedRequest;
        setCompletingId(request.id);
        setCompletionError(null);
        setCompletionResult(null);

        try {
            const result = await completeScheduleSwap(request.id);
            setCompletionResult(result);
            setSelectedRequest(null);
            showSuccess(
                "Schedule swap completed!",
                `You moved to Group ${result.toGroup}. Your schedule has been updated.`,
            );
            setRequests((current) =>
                current ? current.filter((item) => item.id !== request.id) : current,
            );

            try {
                const refreshed = await getOpenSwapRequests();
                setRequests(refreshed.requests);
                setMyGroup(result.toGroup);
            } catch (refreshError) {
                setError(
                    `The swap completed, but available requests could not be refreshed: ${errorMessage(refreshError)}`,
                );
            }
        } catch (err) {
            setCompletionError(errorMessage(err));
        } finally {
            setCompletingId(null);
        }
    }

    if (user?.role !== "Normal Student") {
        return <NoAccess text="Only normal students can view available swap requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {!embedded && (
                <AppHeader
                    title="Available swaps"
                    subtitle="Open requests from students with the same courses who want to join your group"
                />
            )}

            {completionResult && (
                <Alert color="green" title="Schedule swap completed">
                    {completionResult.message}. You moved from Group {completionResult.fromGroup} to
                    Group {completionResult.toGroup}.
                    <Group mt={12}>
                        <Button component={Link} to="/schedule" color="green" variant="filled">
                            View my updated schedule
                        </Button>
                    </Group>
                </Alert>
            )}

            {error && <ErrorState message={error} />}

            {!requests && !error && <LoadingState variant="list" />}

            {requests && requests.length === 0 && (
                <Paper p={32} withBorder>
                    <Stack gap={12} align="flex-start">
                        <Text fw={600}>No available swap requests</Text>
                    </Stack>
                </Paper>
            )}

            {requests && requests.length > 0 && (
                <>
                    <Group justify="space-between" wrap="wrap">
                        <Text>
                            My group:{" "}
                            <Text span inherit fw={700}>
                                {myGroup ? `Group ${myGroup}` : "—"}
                            </Text>
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {requests.length} compatible open{" "}
                            {requests.length === 1 ? "request" : "requests"}
                        </Text>
                    </Group>
                    <Paged items={requests} noun="request">
                        {(shown) => (
                            <Stack gap={16}>
                                {shown.map((request) => (
                                    <OpenSwapRequestCard
                                        key={request.id}
                                        request={request}
                                        completing={completingId === request.id}
                                        onComplete={() => {
                                            setCompletionError(null);
                                            setSelectedRequest(request);
                                        }}
                                    />
                                ))}
                            </Stack>
                        )}
                    </Paged>
                </>
            )}

            <Modal
                opened={selectedRequest !== null}
                onClose={() => {
                    if (!completingId) {
                        setSelectedRequest(null);
                        setCompletionError(null);
                    }
                }}
                title="Complete this schedule swap?"
                centered
                radius="lg"
                size="sm"
                closeOnClickOutside={!completingId}
                closeOnEscape={!completingId}
                withCloseButton={!completingId}
            >
                {selectedRequest && (
                    <Stack gap={18}>
                        {completionError && <Alert color="red">{completionError}</Alert>}
                        <Text fz="sm">
                            You and the student currently in Group {selectedRequest.currentGroup}{" "}
                            will exchange study groups and all timetable sessions.
                        </Text>
                        <Group justify="flex-end" gap={10}>
                            <Button
                                variant="default"
                                disabled={Boolean(completingId)}
                                onClick={() => {
                                    setSelectedRequest(null);
                                    setCompletionError(null);
                                }}
                            >
                                Cancel
                            </Button>
                            <Button
                                color="brand"
                                loading={completingId === selectedRequest.id}
                                onClick={() => void handleCompleteSwap()}
                            >
                                Confirm swap
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </Stack>
    );
}
