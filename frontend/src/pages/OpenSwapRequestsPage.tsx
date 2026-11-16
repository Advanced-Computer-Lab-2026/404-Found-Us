import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Box, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { Link } from "react-router";
import { WeeklyScheduleGrid, type ScheduleCalendarMeeting } from "../components/WeeklySchedule.tsx";
import {
    EmptyState,
    ErrorState,
    Field,
    LoadingState,
    PageStack,
    Panel,
    RecordRow,
} from "../components/ui/index.tsx";
import { statusColor } from "../components/ui/status.ts";
import { ApiError } from "../api/client.ts";
import { getOfferings, type CourseOfferingWithCourse } from "../api/offerings.ts";
import {
    completeScheduleSwap,
    getOpenSwapRequests,
    type CompleteSwapResponse,
    type OpenSwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";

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
        const dayDifference = DAY_ORDER.indexOf(a.slot.day) - DAY_ORDER.indexOf(b.slot.day);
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
    const unavailableSlotCount = request.schedule.allocatedSlots.length - resolvedSlots.length;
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
                !REQUEST_WEEK_DAYS.includes(day) && meetings.some((meeting) => meeting.day === day),
        ),
    ];
    const week = weekDays.map((day) => ({
        day,
        isDayOff: !meetings.some((meeting) => meeting.day === day),
    }));

    return (
        <RecordRow>
            <Stack gap={16}>
                <Group justify="space-between" align="flex-start" wrap="nowrap" gap={12}>
                    <Box miw={0}>
                        <Text fz={14} fw={650}>
                            Currently in Group {request.currentGroup}
                        </Text>
                        <Text fz={12} c="dimmed">
                            Wants to move to one of the groups below · Posted{" "}
                            {formatCreatedAt(request.createdAt)}
                        </Text>
                    </Box>
                    <Badge color={statusColor("Open")} variant="light">
                        Open
                    </Badge>
                </Group>
                <Field label="Requested groups">
                    <Group gap={8}>
                        {request.desiredGroups.map((group) => (
                            <Badge key={group} color="gray" variant="light">
                                Group {group}
                            </Badge>
                        ))}
                    </Group>
                </Field>

                <Field label="Schedule">
                    {resolvedSlots.length === 0 ? (
                        <Text fz={13} c="dimmed">
                            No timetable slots are available for this schedule.
                        </Text>
                    ) : (
                        <WeeklyScheduleGrid week={week} meetings={meetings} />
                    )}
                    {unavailableSlotCount > 0 && (
                        <Text fz={12} c="dimmed" mt={8}>
                            Details for {unavailableSlotCount} timetable{" "}
                            {unavailableSlotCount === 1 ? "slot are" : "slots are"} unavailable.
                        </Text>
                    )}
                </Field>

                <Group justify="flex-end">
                    <Button color="brand" variant="light" loading={completing} onClick={onComplete}>
                        Complete swap
                    </Button>
                </Group>
            </Stack>
        </RecordRow>
    );
}

export function OpenSwapRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<OpenSwapRequest[] | null>(null);
    const [offerings, setOfferings] = useState<CourseOfferingWithCourse[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [selectedRequest, setSelectedRequest] = useState<OpenSwapRequest | null>(null);
    const [completingId, setCompletingId] = useState<string | null>(null);
    const [completionError, setCompletionError] = useState<string | null>(null);
    const [completionResult, setCompletionResult] = useState<CompleteSwapResponse | null>(null);
    const pagination = useListPagination(requests ?? []);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;

        Promise.all([getOpenSwapRequests(), getOfferings({ populateCourse: true })])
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
        return (
            <PageStack>
                <ErrorState message="Only normal students can view available swap requests." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            <Alert color="brand" variant="light">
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

            {error && <ErrorState message={error} />}

            <Panel
                title="Available swap requests"
                description={
                    requests
                        ? `${requests.length} compatible open ${requests.length === 1 ? "request" : "requests"}`
                        : undefined
                }
                actions={
                    <Button component={Link} to="/swap-schedule" variant="default">
                        Manage your swap request
                    </Button>
                }
            >
                {!requests && !error && <LoadingState label="Loading swap requests…" />}

                {requests && requests.length === 0 && (
                    <EmptyState
                        title="No available swap requests"
                        description="There are no open requests that match your current group and registered courses."
                    />
                )}

                {requests && requests.length > 0 && (
                    <Stack gap={8}>
                        {pagination.items.map((request) => (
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
                )}
                <ListPagination {...pagination} onChange={pagination.setPage} />
            </Panel>

            <Modal
                opened={selectedRequest !== null}
                onClose={() => {
                    if (!completingId) {
                        setSelectedRequest(null);
                        setCompletionError(null);
                    }
                }}
                title="Complete this schedule swap?"
                size="sm"
                closeOnClickOutside={!completingId}
                closeOnEscape={!completingId}
                withCloseButton={!completingId}
            >
                {selectedRequest && (
                    <Stack gap={18}>
                        {completionError && <Alert color="red">{completionError}</Alert>}
                        <Text fz={14}>
                            You and the student currently in Group {selectedRequest.currentGroup}{" "}
                            will exchange study groups and all timetable sessions. Your registered
                            courses will stay the same. This change takes effect immediately.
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
        </PageStack>
    );
}
