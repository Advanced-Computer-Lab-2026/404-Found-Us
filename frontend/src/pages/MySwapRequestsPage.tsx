import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Table,
    Text,
} from "@mantine/core";
import { Link } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import {
    getMySwapRequests,
    type MySwapRequest,
    withdrawScheduleSwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";

const STATUS_COLORS: Record<MySwapRequest["status"], string> = {
    Open: "blue",
    Completed: "green",
    Withdrawn: "gray",
    Expired: "orange",
};

const DAY_ORDER = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function errorMessage(error: unknown): string {
    return error instanceof ApiError ? error.message : "Something went wrong";
}

function formatDate(value: string | null): string {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function RequestSchedule({ request }: { request: MySwapRequest }) {
    if (!request.schedule) {
        return (
            <Text fz={13} c="dimmed">
                Schedule details are no longer available for this term.
            </Text>
        );
    }

    const meetings = [...request.schedule.meetings].sort((a, b) => {
        const dayDifference = DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day);
        return dayDifference === 0 ? a.startTime.localeCompare(b.startTime) : dayDifference;
    });

    return (
        <Stack gap={12}>
            <Box>
                <Text fz={14} fw={600} mb={8}>
                    Registered courses
                </Text>
                {request.schedule.registeredCourses.length === 0 ? (
                    <Text fz={13} c="dimmed">
                        No registered courses are listed.
                    </Text>
                ) : (
                    <Group gap={8}>
                        {request.schedule.registeredCourses.map((course) => (
                            <Badge key={course.courseCode} color="brand" variant="outline">
                                {course.courseCode}
                            </Badge>
                        ))}
                    </Group>
                )}
            </Box>

            <Box>
                <Text fz={14} fw={600} mb={8}>
                    Schedule sessions
                </Text>
                {meetings.length === 0 ? (
                    <Text fz={13} c="dimmed">
                        No timetable sessions are available.
                    </Text>
                ) : (
                    <Box style={{ overflowX: "auto" }}>
                        <Table miw={560} striped>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Day</Table.Th>
                                    <Table.Th>Time</Table.Th>
                                    <Table.Th>Course</Table.Th>
                                    <Table.Th>Session</Table.Th>
                                    <Table.Th>Location</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {meetings.map((meeting, index) => (
                                    <Table.Tr
                                        key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.day}-${meeting.startTime}-${index}`}
                                    >
                                        <Table.Td>{meeting.day}</Table.Td>
                                        <Table.Td>
                                            {meeting.startTime}–{meeting.endTime}
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fw={600}>{meeting.courseCode}</Text>
                                            <Text fz={12} c="dimmed">
                                                {meeting.courseName}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text tt="capitalize">{meeting.sessionType}</Text>
                                        </Table.Td>
                                        <Table.Td>{meeting.location}</Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Box>
                )}
            </Box>
        </Stack>
    );
}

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
        <Paper radius="xl" p={24} withBorder>
            <Stack gap={16}>
                <Group justify="space-between" align="flex-start" wrap="wrap" gap={12}>
                    <Box>
                        <Text fz={18} fw={700}>
                            {request.term?.name ?? "Schedule swap"}
                            {request.term?.academicYear ? ` · ${request.term.academicYear}` : ""}
                        </Text>
                        <Text fz={13} c="dimmed" mt={4}>
                            Submitted {formatDate(request.createdAt)}
                        </Text>
                    </Box>
                    <Badge color={STATUS_COLORS[request.status]} variant="light" size="lg">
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

                <Box>
                    <Text fz={14} fw={600} mb={8}>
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
                        <Text fz={13} c="dimmed">
                            No destination groups recorded.
                        </Text>
                    )}
                </Box>

                {request.completedAt && (
                    <Text fz={13} c="dimmed">
                        Completed {formatDate(request.completedAt)}
                    </Text>
                )}

                <RequestSchedule request={request} />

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

export function MySwapRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<MySwapRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<MySwapRequest | null>(null);
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
    const [withdrawError, setWithdrawError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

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
        return <Alert color="red">Only normal students can view their swap requests.</Alert>;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="My swap requests"
                subtitle="Track the status and schedule details of your whole-schedule swap requests"
            />

            {successMessage && <Alert color="green">{successMessage}</Alert>}
            {error && <Alert color="red">{error}</Alert>}

            {!requests && !error && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {requests && requests.length === 0 && (
                <Paper radius="xl" p={32} withBorder>
                    <Stack gap={12} align="flex-start">
                        <Text fw={600}>You have no swap requests</Text>
                        <Text fz={14} c="dimmed">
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
                    <Text fz={14} c="dimmed">
                        {requests.length} {requests.length === 1 ? "request" : "requests"}
                    </Text>
                    {requests.map((request) => (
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
        </Stack>
    );
}
