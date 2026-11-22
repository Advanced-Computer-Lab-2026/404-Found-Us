import { useEffect, useMemo, useState } from "react";
import {
    Accordion,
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
    Text,
} from "@mantine/core";
import { Link } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    WeeklyScheduleGrid,
    type ScheduleCalendarMeeting,
} from "../components/WeeklySchedule.tsx";
import { ApiError } from "../api/client.ts";
import { getOfferings, type CourseOfferingWithCourse } from "../api/offerings.ts";
import {
    completeScheduleSwap,
    getOpenSwapRequests,
    type CompleteSwapResponse,
    type OpenSwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";

const DAY_ORDER = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const REQUEST_WEEK_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const SESSION_TYPE_BY_LABEL = {
    Lecture: "lecture",
    Tutorial: "tutorial",
    Lab: "lab",
} as const;

type ResolvedSlot = {
    course: CourseOfferingWithCourse["course"];
    slot: CourseOfferingWithCourse["slots"][number];
};

function errorMessage(error: unknown): string {
    return error instanceof ApiError ? error.message : "Something went wrong";
}

function formatCreatedAt(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Recently" : date.toLocaleString();
}

function sortSlots(slots: ResolvedSlot[]) {
    return [...slots].sort((a, b) => {
        const dayDifference =
            DAY_ORDER.indexOf(a.slot.day) - DAY_ORDER.indexOf(b.slot.day);
        if (dayDifference !== 0) return dayDifference;
        return a.slot.startTime.localeCompare(b.slot.startTime);
    });
}

function OpenSwapRequestCard({
    request,
    offeringsById,
    completing,
    onComplete,
}: {
    request: OpenSwapRequest;
    offeringsById: Map<string, CourseOfferingWithCourse>;
    completing: boolean;
    onComplete: () => void;
}) {
    const resolvedSlots = sortSlots(
        request.schedule.allocatedSlots.flatMap(({ offeringId, slotId }) => {
            const offering = offeringsById.get(offeringId);
            const slot = offering?.slots.find((candidate) => candidate.id === slotId);
            return offering && slot ? [{ course: offering.course, slot }] : [];
        }),
    );
    const unavailableSlotCount =
        request.schedule.allocatedSlots.length - resolvedSlots.length;
    const meetings: ScheduleCalendarMeeting[] = resolvedSlots.map(({ course, slot }) => ({
        courseCode: course.courseCode,
        courseName: course.courseName,
        sessionType: SESSION_TYPE_BY_LABEL[slot.type],
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
    }));
    const weekDays = [
        ...REQUEST_WEEK_DAYS,
        ...DAY_ORDER.filter(
            (day) =>
                !REQUEST_WEEK_DAYS.includes(day) &&
                meetings.some((meeting) => meeting.day === day),
        ),
    ];
    const week = weekDays.map((day) => ({
        day,
        isDayOff: !meetings.some((meeting) => meeting.day === day),
    }));
    const daysOff = REQUEST_WEEK_DAYS.filter((day) =>
        !meetings.some((meeting) => meeting.day === day),
    );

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

                <Group gap={8}>
                    <Badge variant="light" color="gray">
                        {resolvedSlots.length} timetable slots
                    </Badge>
                    <Badge variant="light" color="teal">
                        {daysOff.length > 0 ? `Days off: ${daysOff.join(", ")}` : "No weekdays off"}
                    </Badge>
                    {unavailableSlotCount > 0 && (
                        <Badge variant="light" color="orange">
                            {unavailableSlotCount} slot details unavailable
                        </Badge>
                    )}
                </Group>

                <Accordion variant="contained" radius="md">
                    <Accordion.Item value={request.id}>
                        <Accordion.Control>Preview peer timetable</Accordion.Control>
                        <Accordion.Panel>
                            {resolvedSlots.length === 0 ? (
                                <Text fz={13} c="dimmed">
                                    No timetable slots are available for this schedule.
                                </Text>
                            ) : (
                                <WeeklyScheduleGrid week={week} meetings={meetings} />
                            )}
                        </Accordion.Panel>
                    </Accordion.Item>
                </Accordion>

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

export function OpenSwapRequestsPage({ embedded = false }: { embedded?: boolean } = {}) {
    const { user } = useAuth();
    const [requests, setRequests] = useState<OpenSwapRequest[] | null>(null);
    const [offerings, setOfferings] = useState<CourseOfferingWithCourse[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<OpenSwapRequest | null>(null);
    const [completingId, setCompletingId] = useState<string | null>(null);
    const [completionError, setCompletionError] = useState<string | null>(null);
    const [completionResult, setCompletionResult] = useState<CompleteSwapResponse | null>(null);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;

        Promise.all([
            getOpenSwapRequests(),
            getOfferings({ populateCourse: true }),
        ])
            .then(([result, availableOfferings]) => {
                if (!cancelled) {
                    setRequests(result.requests);
                    setOfferings(availableOfferings);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });

        return () => {
            cancelled = true;
        };
    }, [user?.role]);

    const offeringsById = useMemo(
        () => new Map(offerings.map((offering) => [offering._id, offering])),
        [offerings],
    );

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
            {!embedded && (
                <AppHeader
                    title="Available swaps"
                    subtitle="Open requests from students with the same courses who want to join your group"
                />
            )}

            <Alert color="blue" variant="light">
                Requests are shown anonymously. Only requests compatible with your processed
                schedule and current group appear here.
            </Alert>

            {completionResult && (
                <Alert color="green" title="Schedule swap completed">
                    {completionResult.message}. You moved from Group {completionResult.fromGroup} to
                    Group {completionResult.toGroup}, and the other student moved into your former
                    group.
                    <Group mt={12}>
                        <Button
                            component={Link}
                            to="/schedule"
                            color="green"
                            variant="filled"
                        >
                            View my updated schedule
                        </Button>
                    </Group>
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
                                offeringsById={offeringsById}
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
