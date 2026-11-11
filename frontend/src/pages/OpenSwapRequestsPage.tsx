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
    completeScheduleSwap,
    getOpenSwapRequests,
    type CompleteSwapResponse,
    type OpenSwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";

const DAY_ORDER = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function errorMessage(error: unknown): string {
    return error instanceof ApiError ? error.message : "Something went wrong";
}

function formatCreatedAt(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Recently" : date.toLocaleString();
}

function sortMeetings(meetings: OpenSwapRequest["schedule"]["meetings"]) {
    return [...meetings].sort((a, b) => {
        const dayDifference =
            DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day);
        if (dayDifference !== 0) return dayDifference;
        return a.startTime.localeCompare(b.startTime);
    });
}

function OpenSwapRequestCard({
    request,
    completing,
    onComplete,
}: {
    request: OpenSwapRequest;
    completing: boolean;
    onComplete: () => void;
}) {
    const meetings = sortMeetings(request.schedule.meetings);

    return (
        <Paper radius="xl" p={24} withBorder>
            <Stack gap={18}>
                <Group justify="space-between" align="flex-start" wrap="wrap" gap={12}>
                    <Box>
                        <Group gap={10}>
                            <Text fz={20} fw={700}>
                                Currently in Group {request.currentGroup}
                            </Text>
                            <Badge color="green" variant="light">
                                Open
                            </Badge>
                        </Group>
                        <Text fz={13} c="dimmed" mt={4}>
                            Wants to move to one of the groups below
                        </Text>
                    </Box>
                    <Text fz={13} c="dimmed">
                        Posted {formatCreatedAt(request.createdAt)}
                    </Text>
                </Group>

                <Box>
                    <Text fz={14} fw={600} mb={8}>
                        Requested groups
                    </Text>
                    <Group gap={8}>
                        {request.desiredGroups.map((group) => (
                            <Badge key={group} color="brand" variant="light" size="lg">
                                Group {group}
                            </Badge>
                        ))}
                    </Group>
                </Box>

                <Box>
                    <Text fz={14} fw={600} mb={8}>
                        Registered courses
                    </Text>
                    <Stack gap={6}>
                        {request.schedule.registeredCourses.map((course) => (
                            <Group
                                key={course.courseCode}
                                justify="space-between"
                                wrap="wrap"
                                gap={4}
                            >
                                <Group gap={8}>
                                    <Badge color="brand" variant="outline">
                                        {course.courseCode}
                                    </Badge>
                                    <Text fz={13}>{course.courseName}</Text>
                                </Group>
                                <Text fz={12} c="dimmed">
                                    {course.creditHours} credits
                                </Text>
                            </Group>
                        ))}
                    </Stack>
                </Box>

                <Box>
                    <Text fz={14} fw={600} mb={8}>
                        Schedule
                    </Text>
                    {meetings.length === 0 ? (
                        <Text fz={13} c="dimmed">
                            No timetable sessions are available for this schedule.
                        </Text>
                    ) : (
                        <Box style={{ overflowX: "auto" }}>
                            <Table miw={680} striped highlightOnHover>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Day</Table.Th>
                                        <Table.Th>Time</Table.Th>
                                        <Table.Th>Course</Table.Th>
                                        <Table.Th>Session</Table.Th>
                                        <Table.Th>Group</Table.Th>
                                        <Table.Th>Location</Table.Th>
                                        <Table.Th>Instructor</Table.Th>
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
                                            <Table.Td>{meeting.groupNumber}</Table.Td>
                                            <Table.Td>{meeting.location}</Table.Td>
                                            <Table.Td>{meeting.instructor ?? "—"}</Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Box>
                    )}
                </Box>

                <Group justify="flex-end">
                    <Button
                        color="brand"
                        loading={completing}
                        onClick={onComplete}
                    >
                        Complete swap
                    </Button>
                </Group>
            </Stack>
        </Paper>
    );
}

export function OpenSwapRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<OpenSwapRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<OpenSwapRequest | null>(null);
    const [completingId, setCompletingId] = useState<string | null>(null);
    const [completionError, setCompletionError] = useState<string | null>(null);
    const [completionResult, setCompletionResult] = useState<CompleteSwapResponse | null>(null);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;

        getOpenSwapRequests()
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
            setRequests((current) =>
                current ? current.filter((item) => item.id !== request.id) : current,
            );

            try {
                const refreshed = await getOpenSwapRequests();
                setRequests(refreshed.requests);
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
        return <Alert color="red">Only normal students can view available swap requests.</Alert>;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Available swaps"
                subtitle="Open requests from students with the same courses who want to join your group"
            />

            <Alert color="blue" variant="light">
                Requests are shown anonymously. Only requests compatible with your processed
                schedule and current group appear here.
            </Alert>

            {completionResult && (
                <Alert color="green" title="Schedule swap completed">
                    {completionResult.message}. You moved from Group {completionResult.fromGroup} to
                    Group {completionResult.toGroup}, and the other student moved into your former
                    group.
                </Alert>
            )}

            {error && <Alert color="red">{error}</Alert>}

            {!requests && !error && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {requests && requests.length === 0 && (
                <Paper radius="xl" p={32} withBorder>
                    <Stack gap={12} align="flex-start">
                        <Text fw={600}>No available swap requests</Text>
                        <Text fz={14} c="dimmed">
                            There are no open requests that match your current group and registered
                            courses.
                        </Text>
                        <Button component={Link} to="/swap-schedule" color="brand" variant="light">
                            Manage your swap request
                        </Button>
                    </Stack>
                </Paper>
            )}

            {requests && requests.length > 0 && (
                <>
                    <Group justify="space-between" wrap="wrap">
                        <Text fz={14} c="dimmed">
                            {requests.length} compatible open{" "}
                            {requests.length === 1 ? "request" : "requests"}
                        </Text>
                        <Button component={Link} to="/swap-schedule" color="brand" variant="light">
                            Manage your swap request
                        </Button>
                    </Group>
                    <Stack gap={16}>
                        {requests.map((request) => (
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
                        <Text fz={14}>
                            You and the student currently in Group {selectedRequest.currentGroup} will
                            exchange study groups and all timetable sessions. Your registered courses
                            will stay the same. This change takes effect immediately.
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
